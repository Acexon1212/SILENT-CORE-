import * as signalR from '@microsoft/signalr';
import type { Bar, BarSubscriptionOptions, BarsRequest, DataFeed, LiveBarMeta, SymbolMatch, SymbolSearchRequest, UnsubscribeFn } from 'openalgo-charts';

const API = 'https://biquote.io/api';
const HUB = 'https://biquote.io/hubs/tick';
const MAX_HISTORY_BARS = 500;
type FeedStatus = 'connecting' | 'live' | 'reconnecting' | 'disconnected' | 'error';
type TickPayload = { symbol?: unknown; bid?: unknown; ask?: unknown; mid?: unknown; spread?: unknown; timestamp?: unknown; source?: unknown; marketState?: unknown; stale?: unknown; quoteAgeSeconds?: unknown; description?: unknown };
type CandlePayload = { symbol?: unknown; interval?: unknown; openTime?: unknown; open?: unknown; high?: unknown; low?: unknown; close?: unknown; volume?: unknown; tickVolume?: unknown; isOpen?: unknown };
type OhlcResponse = { symbol?: string; interval?: string; bars?: unknown };
type SymbolPayload = { name?: unknown; description?: unknown; exchange?: unknown; type?: unknown };
type QuoteListener = (quote: Quote) => void;
type StatusListener = (status: FeedStatus, detail?: string) => void;
type BarListener = { onBar: (bar: Bar) => void; onResync?: () => void };
export type CandleInterval = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d';
export interface Quote { symbol: string; bid: number; ask: number; mid: number; spread: number; timestamp: string; source: string; marketState: string; stale: boolean; quoteAgeSeconds: number }

function isFiniteNumber(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value); }
function toUtcSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value > 10_000_000_000 ? value / 1000 : value);
  if (typeof value !== 'string') return null;
  const parsed = Date.parse(value); return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : null;
}
export type BiQuoteBar = Bar & { tickVolume?: number; volumeType: 'PROVIDER_REPORTED' | 'TICK_COUNT' | 'UNAVAILABLE'; isClosed?: boolean };

export function mapBiQuoteBar(raw: unknown): BiQuoteBar | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const time = toUtcSeconds(row.openTime ?? row.time ?? row.timestamp);
  const { open, high, low, close } = row;
  if (time === null || !isFiniteNumber(open) || !isFiniteNumber(high) || !isFiniteNumber(low) || !isFiniteNumber(close)) return null;
  if (high < Math.max(open, close) || low > Math.min(open, close) || high < low) return null;
  const volume = isFiniteNumber(row.volume) && row.volume >= 0 ? row.volume : undefined;
  const tickVolume = isFiniteNumber(row.tickVolume) && row.tickVolume >= 0 ? row.tickVolume : undefined;
  const volumeType = volume !== undefined ? 'PROVIDER_REPORTED'
    : tickVolume !== undefined ? 'TICK_COUNT' : 'UNAVAILABLE';
  const isClosed = typeof row.isOpen === 'boolean' ? !row.isOpen : undefined;
  return { time, open, high, low, close, ...(volume !== undefined ? { volume } : {}),
    ...(tickVolume !== undefined ? { tickVolume } : {}), volumeType,
    ...(isClosed !== undefined ? { isClosed } : {}) };
}
export function mapTick(raw: TickPayload, nowMs = Date.now()): Quote | null {
  const symbol = typeof raw?.symbol === 'string' ? raw.symbol.trim().toUpperCase() : '';
  const bid = raw?.bid; const ask = raw?.ask;
  const timeSeconds = toUtcSeconds(raw?.timestamp);
  const mid = isFiniteNumber(raw?.mid) ? raw.mid
    : isFiniteNumber(bid) && isFiniteNumber(ask) ? (bid + ask) / 2 : Number.NaN;
  if (!symbol || !isFiniteNumber(bid) || !isFiniteNumber(ask) || !Number.isFinite(mid) ||
      bid <= 0 || ask <= 0 || ask < bid || mid < bid || mid > ask || timeSeconds === null) return null;
  const timestampMs = timeSeconds * 1000;
  const age = Math.floor((nowMs - timestampMs) / 1000);
  // A missing timestamp must never be replaced with the local receive time:
  // doing so would make an old or malformed quote appear freshly updated.
  if (!Number.isFinite(age) || age < -60) return null;
  const providerAge = raw.quoteAgeSeconds;
  const quoteAgeSeconds = isFiniteNumber(providerAge) && providerAge >= 0 ? providerAge : Math.max(0, age);
  const timestamp = new Date(timestampMs).toISOString();
  const spread = isFiniteNumber(raw.spread) && raw.spread >= 0 ? raw.spread : ask - bid;
  return { symbol, bid, ask, mid, spread, timestamp,
    source: typeof raw.source === 'string' ? raw.source : 'BiQuote',
    marketState: typeof raw.marketState === 'string' ? raw.marketState : 'unknown',
    stale: raw.stale === true, quoteAgeSeconds };
}
const HISTORY_REQUEST_TIMEOUT_MS = 12_000;

export async function getHistoryJson<T>(url: string, externalSignal?: AbortSignal, timeoutMs = HISTORY_REQUEST_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const abortFromCaller = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) abortFromCaller();
  else externalSignal?.addEventListener('abort', abortFromCaller, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('BiQuote history request timed out.', 'TimeoutError'));
  }, timeoutMs);
  try {
    return await getJson<T>(url, controller.signal);
  } catch (error) {
    if (timedOut) throw new Error(`BiQuote history request timed out after ${timeoutMs / 1000} seconds.`);
    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', abortFromCaller);
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' }, cache: 'no-store' });
  if (!response.ok) {
    const retryAfter = response.headers.get('Retry-After');
    throw new Error(`BiQuote returned HTTP ${response.status}.${response.status === 429 && retryAfter ? ` Retry after ${retryAfter}s.` : ''}`);
  }
  return response.json() as Promise<T>;
}

class BiQuoteRealtime {
  private readonly connection: signalR.HubConnection;
  private readonly tickListeners = new Map<string, Set<QuoteListener>>();
  private readonly barListeners = new Map<string, Set<BarListener>>();
  private readonly statusListeners = new Set<StatusListener>();
  private readonly sentTicks = new Set<string>();
  private readonly sentBars = new Map<string, Set<string>>();
  private startPromise: Promise<void> | null = null;
  private syncPromise: Promise<void> | null = null;
  private disposed = false;
  private status: FeedStatus = 'connecting';
  constructor(connectionFactory: () => signalR.HubConnection = () => new signalR.HubConnectionBuilder().withUrl(HUB)
    .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
    .configureLogging(signalR.LogLevel.Warning).build()) {
    this.connection = connectionFactory();
    this.connection.on('ReceiveTick', (payload: TickPayload) => {
      const quote = mapTick(payload); if (!quote) return;
      for (const listener of this.tickListeners.get(quote.symbol) ?? []) listener(quote);
    });
    this.connection.on('ReceiveCandle', (payload: CandlePayload) => {
      if (typeof payload.symbol !== 'string' || typeof payload.interval !== 'string') return;
      const bar = mapBiQuoteBar(payload); if (!bar) return;
      for (const listener of this.barListeners.get(this.barKey(payload.symbol, payload.interval)) ?? []) listener.onBar(bar);
    });
    this.connection.onreconnecting((error) => { this.sentTicks.clear(); this.sentBars.clear(); this.setStatus('reconnecting', error?.message); });
    this.connection.onreconnected(async () => {
      this.sentTicks.clear(); this.sentBars.clear(); this.setStatus('live');
      try { await this.syncSubscriptions(); for (const listeners of this.barListeners.values()) for (const listener of listeners) listener.onResync?.(); }
      catch (error) { this.setStatus('error', error instanceof Error ? error.message : 'Failed to restore streams.'); }
    });
    this.connection.onclose((error) => { if (this.disposed) return; this.setStatus('disconnected', error?.message); void this.ensureConnected(); });
  }
  subscribeStatus(listener: StatusListener): UnsubscribeFn { this.statusListeners.add(listener); listener(this.status); return () => this.statusListeners.delete(listener); }
  subscribeQuote(symbol: string, listener: QuoteListener): UnsubscribeFn {
    const set = this.tickListeners.get(symbol) ?? new Set<QuoteListener>(); set.add(listener); this.tickListeners.set(symbol, set);
    void this.ensureConnected().then(() => this.syncSubscriptions()).catch((e: unknown) => this.setStatus('error', e instanceof Error ? e.message : 'Could not subscribe to quotes.'));
    return () => { set.delete(listener); if (!set.size) this.tickListeners.delete(symbol); void this.syncSubscriptions().catch((e: unknown) => this.setStatus('error', e instanceof Error ? e.message : 'Could not update quote subscription.')); };
  }
  subscribeBars(symbol: string, interval: string, listener: BarListener): UnsubscribeFn {
    const key = this.barKey(symbol, interval); const set = this.barListeners.get(key) ?? new Set<BarListener>();
    set.add(listener); this.barListeners.set(key, set);
    void this.ensureConnected().then(() => this.syncSubscriptions()).catch((e: unknown) => this.setStatus('error', e instanceof Error ? e.message : 'Could not subscribe to candles.'));
    return () => { set.delete(listener); if (!set.size) this.barListeners.delete(key); void this.syncSubscriptions().catch((e: unknown) => this.setStatus('error', e instanceof Error ? e.message : 'Could not update candle subscription.')); };
  }
  private barKey(symbol: string, interval: string): string { return `${symbol.toUpperCase()}|${interval}`; }
  private setStatus(status: FeedStatus, detail?: string): void { this.status = status; for (const listener of this.statusListeners) listener(status, detail); }
  private async ensureConnected(): Promise<void> {
    if (this.disposed) return; if (this.startPromise) return this.startPromise;
    if (this.connection.state !== signalR.HubConnectionState.Disconnected) return;
    this.startPromise = (async () => {
      let delay = 1000;
      while (!this.disposed && this.connection.state === signalR.HubConnectionState.Disconnected) {
        this.setStatus('connecting');
        try { await this.connection.start(); this.setStatus('live'); this.sentTicks.clear(); this.sentBars.clear(); await this.syncSubscriptions(); return; }
        catch (error) { this.setStatus('error', error instanceof Error ? error.message : 'SignalR connection failed.');
          await new Promise((resolve) => window.setTimeout(resolve, delay)); delay = Math.min(delay * 2, 30000); }
      }
    })().finally(() => { this.startPromise = null; });
    return this.startPromise;
  }
  private syncSubscriptions(): Promise<void> {
    if (this.disposed || this.connection.state !== signalR.HubConnectionState.Connected) return Promise.resolve();
    if (this.syncPromise) return this.syncPromise.then(() => this.syncSubscriptions());
    this.syncPromise = this.performSyncSubscriptions().finally(() => { this.syncPromise = null; });
    return this.syncPromise;
  }
  private async performSyncSubscriptions(): Promise<void> {
    if (this.disposed || this.connection.state !== signalR.HubConnectionState.Connected) return;
    const activeTicks = new Set(this.tickListeners.keys());
    const addTicks = [...activeTicks].filter((s) => !this.sentTicks.has(s));
    const removeTicks = [...this.sentTicks].filter((s) => !activeTicks.has(s));
    if (addTicks.length) { await this.connection.invoke('Subscribe', addTicks); addTicks.forEach((s) => this.sentTicks.add(s)); }
    if (removeTicks.length) { await this.connection.invoke('Unsubscribe', removeTicks); removeTicks.forEach((s) => this.sentTicks.delete(s)); }
    const activeBars = new Map<string, Set<string>>();
    for (const key of this.barListeners.keys()) { const [symbol, interval] = key.split('|'); if (!symbol || !interval) continue;
      const symbols = activeBars.get(interval) ?? new Set<string>(); symbols.add(symbol); activeBars.set(interval, symbols); }
    for (const interval of new Set([...activeBars.keys(), ...this.sentBars.keys()])) {
      const active = activeBars.get(interval) ?? new Set<string>(); const sent = this.sentBars.get(interval) ?? new Set<string>();
      const add = [...active].filter((s) => !sent.has(s)); const remove = [...sent].filter((s) => !active.has(s));
      if (add.length) { await this.connection.invoke('SubscribeCandles', add, interval); add.forEach((s) => sent.add(s)); }
      if (remove.length) { await this.connection.invoke('UnsubscribeCandles', remove, interval); remove.forEach((s) => sent.delete(s)); }
      if (sent.size) this.sentBars.set(interval, sent); else this.sentBars.delete(interval);
    }
  }
  async close(): Promise<void> {
    this.disposed = true; this.tickListeners.clear(); this.barListeners.clear(); this.statusListeners.clear(); this.sentTicks.clear(); this.sentBars.clear();
    if (this.connection.state !== signalR.HubConnectionState.Disconnected) await this.connection.stop();
  }
}

export class BiQuoteFeed implements DataFeed {
  private readonly realtime: BiQuoteRealtime;
  constructor(connectionFactory?: () => signalR.HubConnection) {
    this.realtime = new BiQuoteRealtime(connectionFactory);
  }
  async getBars(request: BarsRequest): Promise<Bar[]> {
    const url = new URL(`${API}/${encodeURIComponent(request.symbol)}/ohlc`);
    url.searchParams.set('interval', request.interval);
    url.searchParams.set('limit', String(Math.min(Math.max(request.countBack ?? MAX_HISTORY_BARS, 1), MAX_HISTORY_BARS)));
    if (request.from !== undefined && Number.isFinite(request.from)) url.searchParams.set('from', new Date(request.from * 1000).toISOString());
    if (request.to !== undefined && Number.isFinite(request.to)) url.searchParams.set('to', new Date(request.to * 1000).toISOString());
    const data = await getHistoryJson<OhlcResponse>(url.toString(), request.signal);
    if (!Array.isArray(data.bars)) throw new Error(`BiQuote returned no candle history for ${request.symbol}.`);
    const bars = data.bars.map(mapBiQuoteBar).filter((bar): bar is BiQuoteBar => bar !== null).sort((a, b) => a.time - b.time);
    const unique = new Map<number, Bar>(); for (const bar of bars) unique.set(bar.time, bar);
    return [...unique.values()].filter((bar) => (request.from === undefined || bar.time >= request.from) && (request.to === undefined || bar.time <= request.to));
  }
  async getClosedBars(request: BarsRequest): Promise<Bar[]> {
    const url = new URL(`${API}/${encodeURIComponent(request.symbol)}/ohlc`);
    url.searchParams.set('interval', request.interval);
    url.searchParams.set('limit', String(Math.min(Math.max(request.countBack ?? MAX_HISTORY_BARS, 1), MAX_HISTORY_BARS)));
    if (request.from !== undefined && Number.isFinite(request.from)) url.searchParams.set('from', new Date(request.from * 1000).toISOString());
    if (request.to !== undefined && Number.isFinite(request.to)) url.searchParams.set('to', new Date(request.to * 1000).toISOString());
    const data = await getHistoryJson<OhlcResponse>(url.toString(), request.signal);
    if (!Array.isArray(data.bars)) throw new Error(`BiQuote returned no candle history for ${request.symbol}.`);
    const closedRows = data.bars.filter((row) => !!row && typeof row === 'object' && (row as Record<string, unknown>).isOpen === false);
    const bars = closedRows.map(mapBiQuoteBar).filter((bar): bar is BiQuoteBar => bar !== null).sort((a, b) => a.time - b.time);
    const unique = new Map<number, Bar>();
    for (const bar of bars) unique.set(bar.time, bar);
    return [...unique.values()].filter((bar) =>
      (request.from === undefined || bar.time >= request.from) &&
      (request.to === undefined || bar.time <= request.to));
  }

  async searchSymbols(request: SymbolSearchRequest): Promise<SymbolMatch[]> {
    const query = request.query.trim(); if (!query) return [];
    const url = new URL(`${API}/symbols/search`); url.searchParams.set('q', query); url.searchParams.set('limit', '30');
    const data = await getJson<unknown>(url.toString(), request.signal);
    const rows: unknown[] = Array.isArray(data) ? data : data && typeof data === 'object' && Array.isArray((data as {items?: unknown}).items) ? (data as {items: unknown[]}).items : [];
    return rows.flatMap((raw): SymbolMatch[] => {
      if (!raw || typeof raw !== 'object') return []; const item = raw as SymbolPayload;
      if (typeof item.name !== 'string' || !item.name.trim()) return [];
      return [{ symbol: item.name, exchange: typeof item.exchange === 'string' ? item.exchange : 'BiQuote',
        name: typeof item.description === 'string' ? item.description : item.name, assetClass: typeof item.type === 'string' ? item.type : 'Other' }];
    });
  }
  subscribeBars(request: BarsRequest, onBar: (bar: Bar, meta?: LiveBarMeta) => void, options?: BarSubscriptionOptions): UnsubscribeFn {
    return this.realtime.subscribeBars(request.symbol, request.interval, { onBar, onResync: options?.onResync });
  }
  subscribeQuote(symbol: string, listener: QuoteListener): UnsubscribeFn { return this.realtime.subscribeQuote(symbol, listener); }
  subscribeStatus(listener: StatusListener): UnsubscribeFn { return this.realtime.subscribeStatus(listener); }
  async close(): Promise<void> { await this.realtime.close(); }
}
export async function getQuote(symbol: string, signal?: AbortSignal): Promise<Quote> {
  const url = new URL(`${API}/${encodeURIComponent(symbol)}`); url.searchParams.set('allowStale', 'true');
  const raw = await getJson<TickPayload>(url.toString(), signal);
  const quote = mapTick({ ...raw, symbol: typeof raw.symbol === 'string' ? raw.symbol : symbol });
  if (!quote) throw new Error(`BiQuote returned an invalid quote for ${symbol}.`);
  return quote;
}
export async function getActiveSymbols(signal?: AbortSignal): Promise<Array<{symbol:string;name:string;assetClass:string;exchange:string}>> {
  const data = await getJson<unknown>(`${API}/active`, signal); if (!Array.isArray(data)) return [];
  return data.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return []; const item = raw as SymbolPayload;
    if (typeof item.name !== 'string') return [];
    return [{ symbol: item.name, name: typeof item.description === 'string' ? item.description : item.name,
      assetClass: typeof item.type === 'string' ? item.type : 'Other', exchange: typeof item.exchange === 'string' ? item.exchange : 'BiQuote' }];
  });
}
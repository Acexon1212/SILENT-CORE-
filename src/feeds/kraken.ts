import type {
  Bar, BarSubscriptionOptions, BarsRequest, DataFeed, LiveBarMeta,
  SymbolMatch, SymbolSearchRequest, UnsubscribeFn,
} from 'openalgo-charts';
import type { Quote } from './biquote';

const REST = 'https://api.kraken.com/0/public';
const SOCKET = 'wss://ws.kraken.com/v2';
const PAIRS: Record<string, { ws: string; rest: string; name: string }> = {
  BTCUSD: { ws: 'BTC/USD', rest: 'XBTUSD', name: 'Bitcoin / US Dollar' },
  ETHUSD: { ws: 'ETH/USD', rest: 'ETHUSD', name: 'Ether / US Dollar' },
  SOLUSD: { ws: 'SOL/USD', rest: 'SOLUSD', name: 'Solana / US Dollar' },
};
const INTERVALS: Record<string, number> = {
  '1m': 1, '5m': 5, '15m': 15, '30m': 30,
  '1h': 60, '4h': 240, '1d': 1440,
};
type Status = 'connecting' | 'live' | 'reconnecting' | 'disconnected' | 'error';
type StatusListener = (status: Status, detail?: string) => void;
type QuoteListener = (quote: Quote) => void;
type BarListener = { onBar: (bar: Bar, meta?: LiveBarMeta) => void; onResync?: () => void; seedFrom?: Bar };
type KrakenFrame = { channel?: unknown; type?: unknown; data?: unknown; error?: unknown; success?: unknown; method?: unknown };
type RestResponse = { error?: unknown; result?: unknown };

function normaliseSymbol(value: string): string {
  return value.toUpperCase().replace(/[\/_-]/g, '');
}
function pairFor(symbol: string) {
  return PAIRS[normaliseSymbol(symbol)];
}
function numberValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
function timestampSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value);
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return Math.floor(parsed / 1000);
  }
  return null;
}
function canonicalSymbol(wsSymbol: unknown): string | null {
  if (typeof wsSymbol !== 'string') return null;
  const match = Object.entries(PAIRS).find(([, pair]) => pair.ws === wsSymbol);
  return match?.[0] ?? null;
}
function mapWsQuote(raw: Record<string, unknown>): Quote | null {
  const symbol = canonicalSymbol(raw.symbol);
  const bid = numberValue(raw.bid);
  const ask = numberValue(raw.ask);
  if (!symbol || bid === null || ask === null || bid <= 0 || ask < bid) return null;
  const timestamp = typeof raw.timestamp === 'string' ? raw.timestamp : new Date().toISOString();
  const parsed = Date.parse(timestamp);
  const age = Number.isFinite(parsed) ? Math.max(0, Math.floor((Date.now() - parsed) / 1000)) : 0;
  return {
    symbol, bid, ask, mid: (bid + ask) / 2, spread: ask - bid,
    timestamp, source: 'Kraken Spot', marketState: 'open',
    stale: age > 60, quoteAgeSeconds: age,
  };
}
function mapWsBar(raw: Record<string, unknown>): Bar | null {
  const time = timestampSeconds(raw.interval_begin ?? raw.timestamp);
  const open = numberValue(raw.open); const high = numberValue(raw.high);
  const low = numberValue(raw.low); const close = numberValue(raw.close);
  if (time === null || open === null || high === null || low === null || close === null) return null;
  if (high < Math.max(open, close) || low > Math.min(open, close) || high < low) return null;
  const volume = numberValue(raw.volume);
  return volume === null ? { time, open, high, low, close } : { time, open, high, low, close, volume };
}

type KrakenTrade = { symbol: string; time: number; price: number; quantity: number };
function mapWsTrade(raw: Record<string, unknown>): KrakenTrade | null {
  const symbol = canonicalSymbol(raw.symbol);
  const time = timestampSeconds(raw.timestamp);
  const price = numberValue(raw.price);
  const quantity = numberValue(raw.qty);
  if (!symbol || time === null || price === null || price <= 0 || quantity === null || quantity <= 0) return null;
  return { symbol, time, price, quantity };
}
async function requestJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal, headers: { Accept: 'application/json' }, cache: 'no-store', mode: 'cors' });
  } catch (error) {
    if (signal?.aborted) throw error;
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    throw new Error(`Kraken history request failed before an HTTP response (${reason}). Check device connectivity, DNS, and browser access to api.kraken.com; no candles were substituted.`);
  }
  if (!response.ok) throw new Error(`Kraken returned HTTP ${response.status}.`);
  let payload: RestResponse;
  try { payload = await response.json() as RestResponse; }
  catch (error) {
    throw new Error(`Kraken returned an unreadable response: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (Array.isArray(payload.error) && payload.error.length) {
    throw new Error(`Kraken API error: ${payload.error.map(String).join(', ')}`);
  }
  return payload as T;
}
function resultEntry(result: unknown): unknown {
  if (!result || typeof result !== 'object') return null;
  const entries = Object.entries(result as Record<string, unknown>).filter(([key]) => key !== 'last');
  return entries[0]?.[1] ?? null;
}

export async function getKrakenQuote(symbol: string, signal?: AbortSignal): Promise<Quote> {
  const pair = pairFor(symbol);
  if (!pair) throw new Error(`Kraken spot does not currently support ${symbol} in SILENT CORE's verified pair list.`);
  const url = new URL(`${REST}/Ticker`);
  url.searchParams.set('pair', pair.rest);
  const payload = await requestJson<RestResponse>(url.toString(), signal);
  const row = resultEntry(payload.result) as Record<string, unknown> | null;
  const bidArray = row?.b; const askArray = row?.a;
  const bid = Array.isArray(bidArray) ? numberValue(bidArray[0]) : null;
  const ask = Array.isArray(askArray) ? numberValue(askArray[0]) : null;
  if (bid === null || ask === null || bid <= 0 || ask < bid) {
    throw new Error(`Kraken returned an invalid ticker for ${symbol}.`);
  }
  const timestamp = new Date().toISOString();
  return {
    symbol: normaliseSymbol(symbol), bid, ask, mid: (bid + ask) / 2, spread: ask - bid,
    timestamp, source: 'Kraken Spot', marketState: 'open', stale: false, quoteAgeSeconds: 0,
  };
}

class KrakenRealtime {
  private socket: WebSocket | null = null;
  private readonly socketFactory: (url: string) => WebSocket;
  constructor(socketFactory: (url: string) => WebSocket = (url) => new WebSocket(url)) {
    this.socketFactory = socketFactory;
  }
  private readonly quoteListeners = new Map<string, Set<QuoteListener>>();
  private readonly barListeners = new Map<string, Set<BarListener>>();
  private readonly statusListeners = new Set<StatusListener>();
  private readonly sentQuotes = new Set<string>();
  private readonly sentBars = new Set<string>();
  private readonly sentTrades = new Set<string>();
  private readonly latestBars = new Map<string, Bar>();
  private readonly authoritativeBars = new Set<string>();
  private reconnectTimer: number | null = null;
  private heartbeatWatchdog: number | null = null;
  private lastMessageAt = 0;
  private retryDelay = 1000;
  private disposed = false;
  private status: Status = 'disconnected';

  subscribeStatus(listener: StatusListener): UnsubscribeFn {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }
  subscribeQuote(symbol: string, listener: QuoteListener): UnsubscribeFn {
    const key = normaliseSymbol(symbol);
    const pair = pairFor(key);
    if (!pair) throw new Error(`Unsupported Kraken pair: ${symbol}`);
    const set = this.quoteListeners.get(key) ?? new Set<QuoteListener>();
    const first = set.size === 0;
    set.add(listener);
    this.quoteListeners.set(key, set);
    this.connect();
    if (first) this.syncSubscriptions();
    return () => {
      set.delete(listener);
      if (!set.size) {
        this.quoteListeners.delete(key);
        this.syncSubscriptions();
      }
    };
  }
  subscribeBars(symbol: string, interval: string, listener: BarListener): UnsubscribeFn {
    const key = normaliseSymbol(symbol);
    const pair = pairFor(key);
    if (!pair || !INTERVALS[interval]) throw new Error(`Unsupported Kraken symbol/timeframe: ${symbol} ${interval}`);
    const subscriptionKey = this.barKey(key, interval);
    const set = this.barListeners.get(subscriptionKey) ?? new Set<BarListener>();
    const first = set.size === 0;
    set.add(listener);
    this.barListeners.set(subscriptionKey, set);
    if (listener.seedFrom && (!this.latestBars.has(subscriptionKey) ||
      listener.seedFrom.time >= this.latestBars.get(subscriptionKey)!.time)) {
      this.latestBars.set(subscriptionKey, { ...listener.seedFrom });
      this.authoritativeBars.add(subscriptionKey);
    }
    this.connect();
    if (first) this.syncSubscriptions();
    return () => {
      set.delete(listener);
      if (!set.size) {
        this.barListeners.delete(subscriptionKey);
        this.syncSubscriptions();
      }
    };
  }
  private barKey(symbol: string, interval: string): string { return `${symbol}|${interval}`; }
  private setStatus(status: Status, detail?: string): void {
    this.status = status;
    for (const listener of this.statusListeners) listener(status, detail);
  }
  private connect(): void {
    if (this.disposed) return;
    if (this.socket && (this.socket.readyState === 1 || this.socket.readyState === 0)) return;
    if (this.reconnectTimer !== null) { window.clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.setStatus('connecting');
    const socket = this.socketFactory(SOCKET);
    this.socket = socket;
    socket.onopen = () => {
      this.retryDelay = 1000;
      // A TCP/WebSocket handshake is not proof of a working market feed.
      // Remain CONNECTING until a valid ticker or OHLC payload is received.
      this.setStatus('connecting', 'Kraken socket connected; waiting for a valid market-data message.');
      this.sentQuotes.clear();
      this.sentBars.clear();
      this.sentTrades.clear();
      // Keep any history seed (or last forming candle) installed before open.
      // Clearing it here would make the first trade invent a fresh candle open.
      this.syncSubscriptions();
      // Kraken sends an application-level heartbeat about once per second
      // while subscribed. A socket can stay open after an OHLC subscribe ACK
      // yet stop receiving all frames; force the existing reconnect path if
      // the application stream is silent for ten seconds.
      this.lastMessageAt = Date.now();
      this.armHeartbeatWatchdog(socket);
      for (const listeners of this.barListeners.values()) for (const listener of listeners) listener.onResync?.();
    };
    socket.onmessage = (event: MessageEvent<string>) => {
      this.lastMessageAt = Date.now();
      this.armHeartbeatWatchdog(socket);
      this.handleMessage(event.data);
    };
    socket.onerror = () => this.setStatus('error', 'Kraken WebSocket reported a connection error.');
    socket.onclose = () => {
      this.clearHeartbeatWatchdog();
      this.lastMessageAt = 0;
      this.sentQuotes.clear();
      this.sentBars.clear();
      this.sentTrades.clear();
      if (this.disposed) { this.setStatus('disconnected'); return; }
      this.setStatus('reconnecting', 'Kraken WebSocket disconnected; retrying.');
      const delay = this.retryDelay;
      this.retryDelay = Math.min(this.retryDelay * 2, 30000);
      this.reconnectTimer = window.setTimeout(() => {
        this.reconnectTimer = null;
        this.socket = null;
        if (this.quoteListeners.size || this.barListeners.size) this.connect();
        else this.setStatus('disconnected');
      }, delay);
    };
  }
  private clearHeartbeatWatchdog(): void {
    if (this.heartbeatWatchdog !== null) window.clearTimeout(this.heartbeatWatchdog);
    this.heartbeatWatchdog = null;
  }
  private armHeartbeatWatchdog(socket: WebSocket): void {
    this.clearHeartbeatWatchdog();
    if (this.disposed || socket.readyState !== 1 ||
      (!this.quoteListeners.size && !this.barListeners.size)) return;
    this.heartbeatWatchdog = window.setTimeout(() => {
      this.heartbeatWatchdog = null;
      if (this.disposed || this.socket !== socket || socket.readyState !== 1) return;
      const idleMs = Date.now() - this.lastMessageAt;
      if (idleMs < 10_000) {
        this.armHeartbeatWatchdog(socket);
        return;
      }
      this.setStatus('reconnecting', 'Kraken WebSocket is open but no application frames or heartbeats arrived for 10 seconds; reconnecting.');
      // The normal close handler clears subscriptions and reconnects with backoff.
      socket.close(4000, 'Kraken application heartbeat timeout');
    }, 10_000);
  }
  private send(payload: object): void {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(payload));
  }
  private syncSubscriptions(): void {
    if (this.socket?.readyState !== 1) return;
    const activeQuotes = new Set([...this.quoteListeners.keys()].map((key) => pairFor(key)?.ws).filter((v): v is string => !!v));
    const addQuotes = [...activeQuotes].filter((value) => !this.sentQuotes.has(value));
    const removeQuotes = [...this.sentQuotes].filter((value) => !activeQuotes.has(value));
    if (addQuotes.length) {
      this.send({ method: 'subscribe', params: { channel: 'ticker', symbol: addQuotes, event_trigger: 'bbo', snapshot: true } });
      addQuotes.forEach((value) => this.sentQuotes.add(value));
    }
    if (removeQuotes.length) {
      this.send({ method: 'unsubscribe', params: { channel: 'ticker', symbol: removeQuotes, event_trigger: 'bbo' } });
      removeQuotes.forEach((value) => this.sentQuotes.delete(value));
    }

    const activeBars = new Set([...this.barListeners.keys()].map((key) => {
      const [symbol, interval] = key.split('|');
      const pair = symbol ? pairFor(symbol) : undefined;
      return pair && interval ? `${pair.ws}|${INTERVALS[interval]}` : null;
    }).filter((v): v is string => !!v));
    const addBars = [...activeBars].filter((value) => !this.sentBars.has(value));
    const removeBars = [...this.sentBars].filter((value) => !activeBars.has(value));
    for (const value of addBars) {
      const [symbol, interval] = value.split('|');
      if (!symbol || !interval) continue;
      this.send({ method: 'subscribe', params: { channel: 'ohlc', symbol: [symbol], interval: Number(interval), snapshot: true } });
      this.sentBars.add(value);
    }
    for (const value of removeBars) {
      const [symbol, interval] = value.split('|');
      if (!symbol || !interval) continue;
      this.send({ method: 'unsubscribe', params: { channel: 'ohlc', symbol: [symbol], interval: Number(interval) } });
      this.sentBars.delete(value);
      this.latestBars.delete(value);
      this.authoritativeBars.delete(value);
    }

    // Kraken OHLC is trade-triggered. Subscribe to executions too, so each
    // real trade can update the forming candle without inventing price ticks.
    const activeTrades = new Set([...this.barListeners.keys()].map((key) => {
      const [symbol] = key.split('|');
      return symbol ? pairFor(symbol)?.ws : undefined;
    }).filter((value): value is string => !!value));
    const addTrades = [...activeTrades].filter((value) => !this.sentTrades.has(value));
    const removeTrades = [...this.sentTrades].filter((value) => !activeTrades.has(value));
    if (addTrades.length) {
      this.send({ method: 'subscribe', params: { channel: 'trade', symbol: addTrades, snapshot: false } });
      addTrades.forEach((value) => this.sentTrades.add(value));
    }
    if (removeTrades.length) {
      this.send({ method: 'unsubscribe', params: { channel: 'trade', symbol: removeTrades } });
      removeTrades.forEach((value) => this.sentTrades.delete(value));
    }
    if (this.quoteListeners.size || this.barListeners.size) this.armHeartbeatWatchdog(this.socket);
    else this.clearHeartbeatWatchdog();
  }
  private handleMessage(raw: string): void {
    let frame: KrakenFrame;
    try { frame = JSON.parse(raw) as KrakenFrame; } catch { return; }
    if (frame.success === false || frame.error !== undefined) {
      const detail = typeof frame.error === 'string' ? frame.error : 'Kraken rejected a market-data subscription.';
      const method = typeof frame.method === 'string' ? ` (${frame.method})` : '';
      this.setStatus('error', `Kraken subscription error${method}: ${detail}`);
      return;
    }
    if (!Array.isArray(frame.data)) return;
    let receivedValidMarketData = false;
    if (frame.channel === 'trade') {
      for (const value of frame.data) {
        if (!value || typeof value !== 'object') continue;
        const trade = mapWsTrade(value as Record<string, unknown>);
        if (!trade) continue;
        receivedValidMarketData = true;
        for (const [subscriptionKey, listeners] of this.barListeners) {
          const [symbol, interval] = subscriptionKey.split('|');
          const step = interval ? INTERVALS[interval] : undefined;
          if (symbol !== trade.symbol || !step) continue;
          const bucket = Math.floor(trade.time / (step * 60)) * step * 60;
          const previous = this.latestBars.get(subscriptionKey);
          if (previous && bucket < previous.time) continue;
          const sameBucket = previous?.time === bucket;
          if (!sameBucket) this.authoritativeBars.delete(subscriptionKey);
          const bar: Bar = sameBucket && previous
            ? {
                time: bucket, open: previous.open,
                high: Math.max(previous.high, trade.price),
                low: Math.min(previous.low, trade.price),
                close: trade.price,
                ...(previous.volume === undefined ? {} : {
                  // Historical/official OHLC volume already includes its trades.
                  // A locally-built provisional candle accumulates only trade deltas.
                  volume: this.authoritativeBars.has(subscriptionKey)
                    ? previous.volume
                    : previous.volume + trade.quantity,
                }),
              }
            : {
                time: bucket, open: trade.price, high: trade.price,
                low: trade.price, close: trade.price, volume: trade.quantity,
              };
          this.latestBars.set(subscriptionKey, bar);
          for (const listener of listeners) listener.onBar(bar, { provisional: !this.authoritativeBars.has(subscriptionKey) });
        }
      }
    } else if (frame.channel === 'ticker') {
      for (const value of frame.data) {
        if (!value || typeof value !== 'object') continue;
        const quote = mapWsQuote(value as Record<string, unknown>);
        if (!quote) continue;
        receivedValidMarketData = true;
        for (const listener of this.quoteListeners.get(quote.symbol) ?? []) listener(quote);
      }
    } else if (frame.channel === 'ohlc') {
      for (const value of frame.data) {
        if (!value || typeof value !== 'object') continue;
        const rawBar = value as Record<string, unknown>;
        const symbol = canonicalSymbol(rawBar.symbol);
        const bar = mapWsBar(rawBar);
        const interval = numberValue(rawBar.interval);
        if (!symbol || !bar || interval === null) continue;
        const intervalName = Object.entries(INTERVALS).find(([, minutes]) => minutes === interval)?.[0];
        if (!intervalName) continue;
        receivedValidMarketData = true;
        const subscriptionKey = this.barKey(symbol, intervalName);
        const previous = this.latestBars.get(subscriptionKey);
        if (!previous || bar.time >= previous.time) {
          this.latestBars.set(subscriptionKey, bar);
          this.authoritativeBars.add(subscriptionKey);
        }
        for (const listener of this.barListeners.get(subscriptionKey) ?? []) listener.onBar(bar);
      }
    }
    if (receivedValidMarketData) this.setStatus('live');
  }
  async close(): Promise<void> {
    this.disposed = true;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.clearHeartbeatWatchdog();
    this.lastMessageAt = 0;
    this.quoteListeners.clear();
    this.barListeners.clear();
    this.statusListeners.clear();
    this.sentQuotes.clear();
    this.sentBars.clear();
    this.sentTrades.clear();
    this.latestBars.clear();
    this.authoritativeBars.clear();
    this.socket?.close(1000, 'SILENT CORE feed closed');
    this.socket = null;
    this.setStatus('disconnected');
  }
}

export class KrakenFeed implements DataFeed {
  private readonly realtime: KrakenRealtime;
  constructor(socketFactory?: (url: string) => WebSocket) {
    this.realtime = new KrakenRealtime(socketFactory);
  }

  async getBars(request: BarsRequest): Promise<Bar[]> {
    const pair = pairFor(request.symbol);
    const interval = INTERVALS[request.interval];
    if (!pair || !interval) throw new Error(`Kraken spot pair/timeframe unavailable: ${request.symbol} ${request.interval}`);
    const url = new URL(`${REST}/OHLC`);
    url.searchParams.set('pair', pair.rest);
    url.searchParams.set('interval', String(interval));
    if (request.from !== undefined && Number.isFinite(request.from)) url.searchParams.set('since', String(Math.floor(request.from)));
    const payload = await requestJson<RestResponse>(url.toString(), request.signal);
    const rows = resultEntry(payload.result);
    if (!Array.isArray(rows)) throw new Error(`Kraken returned no OHLC history for ${request.symbol}.`);
    const bars: Bar[] = [];
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 7) continue;
      const [rawTime, rawOpen, rawHigh, rawLow, rawClose, , rawVolume] = row;
      const time = numberValue(rawTime); const open = numberValue(rawOpen);
      const high = numberValue(rawHigh); const low = numberValue(rawLow); const close = numberValue(rawClose);
      if (time === null || open === null || high === null || low === null || close === null) continue;
      if (high < Math.max(open, close) || low > Math.min(open, close) || high < low) continue;
      const volume = numberValue(rawVolume);
      bars.push(volume === null ? { time: Math.floor(time), open, high, low, close } :
        { time: Math.floor(time), open, high, low, close, volume });
    }
    const unique = new Map<number, Bar>();
    for (const bar of bars) unique.set(bar.time, bar);
    return [...unique.values()].sort((a, b) => a.time - b.time)
      .filter((bar) => (request.from === undefined || bar.time >= request.from) &&
        (request.to === undefined || bar.time <= request.to))
      .slice(-Math.min(Math.max(request.countBack ?? 500, 1), 720));
  }
  async searchSymbols(request: SymbolSearchRequest): Promise<SymbolMatch[]> {
    const query = request.query.trim().toUpperCase();
    return Object.entries(PAIRS).filter(([symbol, pair]) =>
      !query || symbol.includes(query) || pair.ws.includes(query))
      .map(([symbol, pair]) => ({
        symbol, exchange: 'Kraken', name: pair.name, assetClass: 'Crypto Spot',
      }));
  }
  subscribeBars(
    request: BarsRequest,
    onBar: (bar: Bar, meta?: LiveBarMeta) => void,
    options?: BarSubscriptionOptions,
  ): UnsubscribeFn {
    let lastStreamUpdateAt = Date.now() - 10_000;
    let pollInFlight = false;
    let stopped = false;
    const stopRealtime = this.realtime.subscribeBars(request.symbol, request.interval, {
      onBar: (bar, meta) => {
        lastStreamUpdateAt = Date.now();
        onBar(bar, meta);
      },
      onResync: options?.onResync,
      seedFrom: options?.seedFrom,
    });

    // WebSocket is the low-latency path. If it stays connected but stops
    // delivering candle updates, poll Kraken's authoritative OHLC endpoint.
    // This is real exchange OHLC, not a quote-derived or animated candle.
    const pollTimer = window.setInterval(() => {
      if (stopped || pollInFlight || Date.now() - lastStreamUpdateAt < 7_000) return;
      pollInFlight = true;
      void this.getBars({ ...request, countBack: 2, noCache: true })
        .then((bars) => {
          if (stopped || !bars.length) return;
          const latest = bars[bars.length - 1]!;
          lastStreamUpdateAt = Date.now();
          onBar(latest);
        })
        .catch((error: unknown) => {
          console.warn(`[SILENT CORE] Kraken OHLC fallback poll failed for ${request.symbol} ${request.interval}:`, error);
        })
        .finally(() => { pollInFlight = false; });
    }, 5_000);

    return () => {
      stopped = true;
      window.clearInterval(pollTimer);
      stopRealtime();
    };
  }
  subscribeQuote(symbol: string, listener: QuoteListener): UnsubscribeFn {
    return this.realtime.subscribeQuote(symbol, listener);
  }
  subscribeStatus(listener: StatusListener): UnsubscribeFn {
    return this.realtime.subscribeStatus(listener);
  }
  async close(): Promise<void> { await this.realtime.close(); }
}

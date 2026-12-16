import type {
  Bar, BarSubscriptionOptions, BarsRequest, DataFeed, LiveBarMeta,
  SymbolMatch, SymbolSearchRequest, UnsubscribeFn,
} from 'openalgo-charts';
import { BiQuoteFeed, getQuote as getBiQuote, type BiQuoteBar, type Quote } from './biquote';
import { toClosedCandleEvent, type ClosedCandleEvent } from './candle-archive.js';
import { CandleCache } from './bar-cache';
import { providerForSymbol, type MarketProviderId } from './provider-routing.js';
import { sanitizeBars, type BarQualityReport } from './data-quality.js';
import { createBarRecovery } from './bar-recovery.js';
import { subscribeWithHistoryFallback } from './live-bar-fallback.js';
export { providerForSymbol, providerLabel } from './provider-routing.js';
export type { MarketProviderId } from './provider-routing.js';

type FeedStatus = 'connecting' | 'live' | 'reconnecting' | 'disconnected' | 'error';
type StatusListener = (status: FeedStatus, detail?: string) => void;
type ClosedCandleSink = (events: readonly ClosedCandleEvent[]) => void | Promise<void>;
export type ArchiveBarReader = (request: BarsRequest) => Promise<Bar[]>;
export type CacheHealth = { state: 'READY' | 'DEGRADED'; detail?: string };

export class MultiProviderFeed implements DataFeed {
  constructor(
    private readonly onQuality?: (symbol: string, interval: string, report: BarQualityReport) => void,
    private readonly onCacheHealth?: (health: CacheHealth) => void,
    private readonly onClosedCandle?: ClosedCandleSink,
    private readonly readArchivedBars?: ArchiveBarReader,
  ) {}
  private readonly biquote = new BiQuoteFeed();
  private readonly cache = new CandleCache();
  private readonly lastCacheWrite = new Map<string, number>();
  private activeSymbol = 'EURUSD';
  private readonly qualityReports = new Map<string, BarQualityReport>();
  private readonly lastBarTimes = new Map<string, number>();
  private readonly lastBars = new Map<string, Bar>();
  private cacheHealth: CacheHealth = { state: 'READY' };

  getCacheHealth(): CacheHealth { return this.cacheHealth; }

  private setCacheHealth(error?: unknown): void {
    this.cacheHealth = error
      ? { state: 'DEGRADED', detail: error instanceof Error ? error.message : String(error) }
      : { state: 'READY' };
    this.onCacheHealth?.(this.cacheHealth);
  }

  getDataQuality(symbol: string, interval: string): BarQualityReport | null {
    return this.qualityReports.get(`${providerForSymbol(symbol)}|${symbol.toUpperCase()}|${interval}`) ?? null;
  }

  setActiveSymbol(symbol: string): void { this.activeSymbol = symbol; }

  async getClosedBars(request: BarsRequest): Promise<Bar[]> {
    const providerId = providerForSymbol(request.symbol);
    const rawBars = await this.biquote.getClosedBars(request);
    const result = sanitizeBars(rawBars, request.interval, Date.now(), { symbol: request.symbol });
    this.qualityReports.set(`${providerId}|${request.symbol.toUpperCase()}|${request.interval}`, result.report);
    this.onQuality?.(request.symbol, request.interval, result.report);
    const bars = result.bars.filter((bar) => bar.isClosed === true);
    // Analysis must not wait for the optional private archive. The scanner's
    // history AbortSignal covers provider retrieval only; coupling Supabase
    // persistence to this promise can make a successful OHLC response appear
    // to have timed out. Archive writes remain best-effort and idempotent.
    void this.publishClosedBars(request.symbol, request.interval, bars as BiQuoteBar[]);
    return bars;
  }

  private async publishClosedBars(
    symbol: string,
    interval: string,
    bars: readonly BiQuoteBar[],
    propagateError = false,
  ): Promise<void> {
    if (!this.onClosedCandle) return;
    const events = bars.flatMap((bar) => {
      const event = toClosedCandleEvent(bar, symbol, interval, providerForSymbol(symbol));
      return event ? [event] : [];
    });
    if (!events.length) return;
    try {
      await this.onClosedCandle(events);
    } catch (error) {
      console.warn('[SILENT CORE] Closed-candle archive callback failed:', error);
      if (propagateError) throw error;
    }
  }

  async getBars(request: BarsRequest): Promise<Bar[]> {
    const providerId = providerForSymbol(request.symbol);
    const source = this.provider(request.symbol);
    let liveBars: Bar[];
    try {
      liveBars = await source.getBars(request);
      if (liveBars.length) {
        // IndexedDB is an optional chart cache. Never hold the chart's history
        // response open while a local persistence operation completes.
        void this.cache.save(providerId, request.symbol, request.interval, liveBars)
          .then(() => this.setCacheHealth()).catch((error: unknown) => this.setCacheHealth(error));
      }
    } catch (error) {
      // Authoritative reconnect repairs must not silently fall back to stale
      // IndexedDB data; the chart needs to know the network refresh failed.
      if (request.noCache) throw error;
      const cached = await this.readCache(providerId, request);
      let archived: Bar[] = [];
      if (this.readArchivedBars) {
        try {
          archived = await this.readArchivedBars(request);
        } catch (archiveError) {
          console.warn('[SILENT CORE] Authenticated candle archive fallback failed:', archiveError);
        }
      }
      const fallback = new Map<number, Bar>();
      for (const bar of cached) fallback.set(bar.time, bar);
      for (const bar of archived) fallback.set(bar.time, bar);
      if (fallback.size) {
        const result = sanitizeBars([...fallback.values()], request.interval, Date.now(), { symbol: request.symbol });
        this.qualityReports.set(`${providerId}|${request.symbol.toUpperCase()}|${request.interval}`, result.report);
        this.onQuality?.(request.symbol, request.interval, result.report);
        if (result.bars.length) {
          const key = `${providerId}|${request.symbol.toUpperCase()}|${request.interval}`;
          const tail = result.bars[result.bars.length - 1]!;
          this.lastBarTimes.set(key, tail.time);
          this.lastBars.set(key, tail);
        }
        const sourceLabel = archived.length ? 'authenticated Supabase archive + local cache' : 'local IndexedDB cache';
        this.setCacheHealth(new Error(`BiQuote history unavailable; showing verified closed candles from ${sourceLabel}. Live prices still depend on the provider stream.`));
        return result.bars;
      }
      throw error;
    }

    const cached = request.noCache ? [] : await this.readCache(providerId, request);
    const combined = new Map<number, Bar>();
    for (const bar of cached) combined.set(bar.time, bar);
    for (const bar of liveBars) combined.set(bar.time, bar);
    const result = sanitizeBars([...combined.values()], request.interval, Date.now(), { symbol: request.symbol });
    this.qualityReports.set(`${providerId}|${request.symbol.toUpperCase()}|${request.interval}`, result.report);
    this.onQuality?.(request.symbol, request.interval, result.report);
    // Archive provider history as it is loaded by the chart and multi-market
    // scanner, not only when the user manually opens the Research Lab. The
    // archive converter accepts only explicit provider-confirmed closed bars.
    // Repeated scanner passes are safe because the archive uses idempotency keys.
    const confirmedClosedBars = result.bars.filter(
      (bar) => (bar as BiQuoteBar).isClosed === true,
    ) as BiQuoteBar[];
    // Private archive publication is optional and must not block the chart.
    // The provider response is already validated; archive latency or an offline
    // Supabase session must not be mistaken for a market-history timeout.
    void this.publishClosedBars(request.symbol, request.interval, confirmedClosedBars);
    const visibleBars = result.bars
      .filter((bar) => (request.from === undefined || bar.time >= request.from) &&
        (request.to === undefined || bar.time <= request.to))
      .slice(-Math.max(1, Math.min(request.countBack ?? 500, 12000)));
    if (visibleBars.length) {
      const key = `${providerId}|${request.symbol.toUpperCase()}|${request.interval}`;
      const tail = visibleBars[visibleBars.length - 1]!;
      this.lastBarTimes.set(key, tail.time);
      this.lastBars.set(key, tail);
    }
    return visibleBars;
  }

  async searchSymbols(request: SymbolSearchRequest): Promise<SymbolMatch[]> {
    return this.biquote.searchSymbols(request);
  }

  subscribeBars(
    request: BarsRequest,
    onBar: (bar: Bar, meta?: LiveBarMeta) => void,
    options?: BarSubscriptionOptions,
  ): UnsubscribeFn {
    const providerId = providerForSymbol(request.symbol);
    const seriesKey = [providerId, request.symbol.toUpperCase(), request.interval].join('|');
    const recovery = createBarRecovery({
      symbol: request.symbol,
      interval: request.interval,
      fetchHistory: ({ from, to, countBack }) => this.provider(request.symbol).getBars({
        ...request, from, to, countBack,
      }),
      onBar: (bar, meta, recovered) => {
        const lastWrite = this.lastCacheWrite.get(seriesKey) ?? 0;
        if (recovered || Date.now() - lastWrite >= 5000) {
          this.lastCacheWrite.set(seriesKey, Date.now());
          void this.cache.save(providerId, request.symbol, request.interval, [bar])
            .then(() => this.setCacheHealth()).catch((error: unknown) => this.setCacheHealth(error));
        }
        const lastKnown = this.lastBarTimes.get(seriesKey) ?? 0;
        if (bar.time > lastKnown) this.lastBarTimes.set(seriesKey, bar.time);
        void this.publishClosedBars(request.symbol, request.interval, [bar as BiQuoteBar]);
        onBar(bar, meta);
      },
      onError: (error) => console.warn(`[SILENT CORE] Candle recovery failed for ${request.symbol} ${request.interval}:`, error.message),
    });
    // The chart's seed is the full OHLCV snapshot, not just its timestamp.
    // Live candle builders need the real open and volume to continue this bucket.
    const seed = options?.seedFrom ?? this.lastBars.get(seriesKey);
    if (seed) recovery.seed(seed.time);
    else {
      const lastKnown = this.lastBarTimes.get(seriesKey);
      if (lastKnown !== undefined) recovery.seed(lastKnown);
    }
    const source = this.provider(request.symbol);
    const stopProvider = subscribeWithHistoryFallback({
      request,
      getBars: (pollRequest) => source.getBars(pollRequest),
      subscribeBars: (streamRequest, onBar, streamOptions) =>
        source.subscribeBars(streamRequest, onBar, streamOptions),
      options: {
        ...options,
        onResync: () => {
          void recovery.resync().finally(() => options?.onResync?.());
        },
      },
      onBar: (bar, meta) => { void recovery.push(bar, meta); },
      onError: (error) => console.warn(
        '[SILENT CORE] Authoritative candle fallback failed for ' +
          request.symbol + ' ' + request.interval + ':',
        error.message,
      ),
    });
    return () => {
      recovery.close();
      stopProvider();
    };
  }

  subscribeQuote(symbol: string, listener: (quote: Quote) => void): UnsubscribeFn {
    return this.provider(symbol).subscribeQuote(symbol, listener);
  }

  subscribeStatus(listener: StatusListener): UnsubscribeFn {
    return this.subscribeStatusForSymbol(this.activeSymbol, listener);
  }

  subscribeStatusForSymbol(symbol: string, listener: StatusListener): UnsubscribeFn {
    return this.provider(symbol).subscribeStatus(listener);
  }

  async close(): Promise<void> {
    this.lastCacheWrite.clear();
    this.lastBars.clear();
    this.lastBarTimes.clear();
    await this.biquote.close();
    this.cache.close();
  }

  private async readCache(provider: MarketProviderId, request: BarsRequest): Promise<Bar[]> {
    try {
      const rows = await this.cache.read(
        provider, request.symbol, request.interval, request.from, request.to,
        Math.min(request.countBack ?? 12000, 12000),
      );
      return rows;
    } catch (error) {
      this.setCacheHealth(error);
      return [];
    }
  }

  private provider(_symbol: string): BiQuoteFeed {
    return this.biquote;
  }
}

export async function getMarketQuote(symbol: string, signal?: AbortSignal): Promise<Quote> {
  return getBiQuote(symbol, signal);
}

import type {
  Bar, BarSubscriptionOptions, BarsRequest, DataFeed, LiveBarMeta,
  SymbolMatch, SymbolSearchRequest, UnsubscribeFn,
} from 'openalgo-charts';
import { BiQuoteFeed, getQuote as getBiQuote, type Quote } from './biquote';
import { getKrakenQuote, KrakenFeed } from './kraken';

export type MarketProviderId = 'BiQuote' | 'Kraken';
type FeedStatus = 'connecting' | 'live' | 'reconnecting' | 'disconnected' | 'error';
type StatusListener = (status: FeedStatus, detail?: string) => void;

const KRAKEN_PAIRS = new Set(['BTCUSD', 'ETHUSD', 'SOLUSD']);
function cleanSymbol(symbol: string): string {
  return symbol.toUpperCase().replace(/[\/_-]/g, '');
}

export function providerForSymbol(symbol: string): MarketProviderId {
  return KRAKEN_PAIRS.has(cleanSymbol(symbol)) ? 'Kraken' : 'BiQuote';
}
export function providerLabel(symbol: string): string {
  return providerForSymbol(symbol) === 'Kraken' ? 'KRAKEN SPOT' : 'BIQUOTE';
}

export class MultiProviderFeed implements DataFeed {
  private readonly biquote = new BiQuoteFeed();
  private readonly kraken = new KrakenFeed();
  private activeSymbol = 'EURUSD';

  setActiveSymbol(symbol: string): void { this.activeSymbol = symbol; }

  async getBars(request: BarsRequest): Promise<Bar[]> {
    return this.provider(request.symbol).getBars(request);
  }

  async searchSymbols(request: SymbolSearchRequest): Promise<SymbolMatch[]> {
    const [fxAndCfd, crypto] = await Promise.all([
      this.biquote.searchSymbols(request),
      this.kraken.searchSymbols(request),
    ]);
    const preferred = fxAndCfd.filter((item) => providerForSymbol(item.symbol) !== 'Kraken');
    return [...preferred, ...crypto];
  }

  subscribeBars(
    request: BarsRequest,
    onBar: (bar: Bar, meta?: LiveBarMeta) => void,
    options?: BarSubscriptionOptions,
  ): UnsubscribeFn {
    return this.provider(request.symbol).subscribeBars(request, onBar, options);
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
    await Promise.all([this.biquote.close(), this.kraken.close()]);
  }

  private provider(symbol: string): BiQuoteFeed | KrakenFeed {
    return providerForSymbol(symbol) === 'Kraken' ? this.kraken : this.biquote;
  }
}

export async function getMarketQuote(symbol: string, signal?: AbortSignal): Promise<Quote> {
  return providerForSymbol(symbol) === 'Kraken'
    ? getKrakenQuote(symbol, signal)
    : getBiQuote(symbol, signal);
}

export type MarketSession = 'OPEN' | 'CLOSED' | 'UNKNOWN';
export interface QuoteFreshness {
  state: MarketSession;
  stale: boolean;
  ageSeconds: number;
}
export function isForexSymbol(symbol: string): boolean;
export function isCryptoSymbol(symbol: string): boolean;
export function isForexWeekendClosed(timestampMs: number): boolean;
export function marketSession(symbol: string, providerState?: string, timestampMs?: number): MarketSession;
export function quoteFreshness(quote: {symbol?: string; marketState?: string; stale?: boolean; quoteAgeSeconds?: number; timestamp?: string}, nowMs?: number, thresholdSeconds?: number): QuoteFreshness;
export function isExpectedForexClosure(symbol: string | undefined, timestampSeconds: number): boolean;

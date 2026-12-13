export type MarketProviderId = 'BiQuote' | 'Kraken';
export function providerForSymbol(symbol: string): MarketProviderId;
export function providerLabel(symbol: string): 'KRAKEN SPOT' | 'BIQUOTE';

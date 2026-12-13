import { describe, expect, it } from 'vitest';
import { providerForSymbol, providerLabel } from './market-feed';

describe('market provider routing', () => {
  it.each(['BTCUSD', 'BTC/USD', 'btc-usd'])('routes %s to Kraken Spot', (symbol) => {
    expect(providerForSymbol(symbol)).toBe('Kraken');
    expect(providerLabel(symbol)).toBe('KRAKEN SPOT');
  });

  it.each(['ETHUSD', 'SOLUSD'])('routes %s to Kraken Spot', (symbol) => {
    expect(providerForSymbol(symbol)).toBe('Kraken');
  });

  it.each(['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'US30'])('routes %s to BiQuote', (symbol) => {
    expect(providerForSymbol(symbol)).toBe('BiQuote');
    expect(providerLabel(symbol)).toBe('BIQUOTE');
  });

  it('does not silently route an unapproved crypto symbol to Kraken', () => {
    expect(providerForSymbol('BTCUSDT')).toBe('BiQuote');
  });
});

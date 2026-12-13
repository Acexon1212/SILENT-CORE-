import test from 'node:test';
import assert from 'node:assert/strict';
import { providerForSymbol, providerLabel } from '../src/feeds/provider-routing.js';

test('routes every instrument through the sole configured provider', () => {
  for (const symbol of ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'US30', 'BTCUSD', 'BTC/USD', 'ETHUSD', 'SOLUSD', 'BTCUSDT']) {
    assert.equal(providerForSymbol(symbol), 'BiQuote');
    assert.equal(providerLabel(symbol), 'BIQUOTE');
  }
});

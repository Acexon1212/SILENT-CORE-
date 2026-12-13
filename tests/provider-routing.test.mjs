import test from 'node:test';
import assert from 'node:assert/strict';
import { providerForSymbol, providerLabel } from '../src/feeds/provider-routing.js';

test('normalises Kraken pair formats before routing', () => {
  for (const symbol of ['BTCUSD', 'BTC/USD', 'btc-usd']) {
    assert.equal(providerForSymbol(symbol), 'Kraken');
    assert.equal(providerLabel(symbol), 'KRAKEN SPOT');
  }
});

test('routes only explicitly enabled spot pairs to Kraken', () => {
  for (const symbol of ['ETHUSD', 'SOLUSD']) {
    assert.equal(providerForSymbol(symbol), 'Kraken');
  }
});

test('routes initial FX, metal and index CFD instruments to BiQuote', () => {
  for (const symbol of ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'US30']) {
    assert.equal(providerForSymbol(symbol), 'BiQuote');
    assert.equal(providerLabel(symbol), 'BIQUOTE');
  }
});

test('does not silently route an unapproved symbol to Kraken', () => {
  assert.equal(providerForSymbol('BTCUSDT'), 'BiQuote');
});

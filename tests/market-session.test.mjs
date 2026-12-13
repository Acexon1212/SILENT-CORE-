import test from 'node:test';
import assert from 'node:assert/strict';
import { isForexSymbol, marketSession, quoteFreshness, isExpectedForexClosure } from '../src/feeds/market-session.js';

const utc = (value) => Date.parse(value);

test('classifies supported crypto as continuously open', () => {
  assert.equal(marketSession('BTCUSD', 'unknown', utc('2026-12-12T12:00:00Z')), 'OPEN');
});

test('provider market state takes precedence over symbol inference', () => {
  assert.equal(marketSession('BTCUSD', 'closed', utc('2026-12-12T12:00:00Z')), 'CLOSED');
  assert.equal(marketSession('EURUSD', 'open', utc('2026-12-12T12:00:00Z')), 'OPEN');
});

test('recognises weekend FX closure without declaring all non-crypto markets open', () => {
  assert.equal(isForexSymbol('EURUSD'), true);
  assert.equal(marketSession('EURUSD', 'unknown', utc('2026-12-12T12:00:00Z')), 'CLOSED');
  assert.equal(marketSession('XAUUSD', 'unknown', utc('2026-12-12T12:00:00Z')), 'UNKNOWN');
});

test('does not flag old quotes as stale while provider reports market closed', () => {
  const result = quoteFreshness({ symbol: 'EURUSD', marketState: 'closed', quoteAgeSeconds: 86400 }, utc('2026-12-12T12:00:00Z'));
  assert.deepEqual(result, { state: 'CLOSED', stale: false, ageSeconds: 86400 });
});

test('uses a conservative threshold for FX and continuous threshold for crypto', () => {
  assert.equal(quoteFreshness({ symbol: 'EURUSD', marketState: 'open', quoteAgeSeconds: 75 }, utc('2026-12-11T12:00:00Z')).stale, false);
  assert.equal(quoteFreshness({ symbol: 'BTCUSD', marketState: 'open', quoteAgeSeconds: 75 }, utc('2026-12-11T12:00:00Z')).stale, true);
});

test('identifies only expected FX weekend intervals as closures', () => {
  assert.equal(isExpectedForexClosure('EURUSD', Math.floor(utc('2026-12-12T12:00:00Z') / 1000)), true);
  assert.equal(isExpectedForexClosure('BTCUSD', Math.floor(utc('2026-12-12T12:00:00Z') / 1000)), false);
});

test('adjusts fallback FX weekend opening for US daylight saving time',()=>{
  assert.equal(marketSession('EURUSD','unknown',utc('2026-07-12T20:30:00Z')),'CLOSED');
  assert.equal(marketSession('EURUSD','unknown',utc('2026-07-12T21:30:00Z')),'UNKNOWN');
  assert.equal(marketSession('EURUSD','unknown',utc('2026-12-13T21:30:00Z')),'CLOSED');
  assert.equal(marketSession('EURUSD','unknown',utc('2026-12-13T22:30:00Z')),'UNKNOWN');
});


test('quote age advances from provider timestamp while market is closed', () => {
  const receivedAt = utc('2026-12-13T12:00:00Z');
  const quote = {
    symbol: 'EURUSD', marketState: 'closed', quoteAgeSeconds: 5,
    timestamp: new Date(receivedAt - 5000).toISOString(),
  };
  const later = quoteFreshness(quote, receivedAt + 60_000);
  assert.equal(later.state, 'CLOSED');
  assert.equal(later.ageSeconds, 65);
  assert.equal(later.stale, false);
});

test('quote age advances from timestamp even when provider age snapshot is absent', () => {
  const receivedAt = utc('2026-12-13T12:00:00Z');
  const later = quoteFreshness({
    symbol: 'EURUSD', marketState: 'closed',
    timestamp: new Date(receivedAt - 10_000).toISOString(),
  }, receivedAt + 30_000);
  assert.equal(later.ageSeconds, 40);
});

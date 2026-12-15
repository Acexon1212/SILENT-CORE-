import test from 'node:test';
import assert from 'node:assert/strict';
import { toClosedCandleEvent } from '../src/feeds/candle-archive.ts';

const bar = (overrides = {}) => ({
  time: 1_765_785_600,
  open: 100,
  high: 105,
  low: 99,
  close: 103,
  volume: 0,
  tickVolume: 412,
  volumeType: 'PROVIDER_REPORTED',
  isClosed: true,
  ...overrides,
});

test('normalizes only explicitly closed provider candles with stable idempotency', () => {
  const observedAt = new Date('2026-12-15T19:00:00.000Z');
  const first = toClosedCandleEvent(bar(), 'btcusd', '5m', 'BiQuote', observedAt);
  const repeated = toClosedCandleEvent(bar(), 'BTCUSD', '5m', 'BiQuote', observedAt);
  assert.ok(first);
  assert.deepEqual(repeated, first);
  assert.equal(first.symbol, 'BTCUSD');
  assert.equal(first.timeframe, '5m');
  assert.equal(first.volume, 0);
  assert.equal(first.tickVolume, 412);
  assert.equal(first.volumeSource, 'PROVIDER_REPORTED');
  assert.equal(first.closeEvidence, 'PROVIDER_ISOPEN_FALSE');
  assert.equal(first.closedAt, '2025-12-15T08:05:00.000Z');
});

test('does not promote forming or unknown-finality candles to archive events', () => {
  assert.equal(toClosedCandleEvent(bar({ isClosed: false }), 'BTCUSD', '5m', 'BiQuote'), null);
  assert.equal(toClosedCandleEvent(bar({ isClosed: undefined }), 'BTCUSD', '5m', 'BiQuote'), null);
});

test('keeps tick count separate from provider-reported volume', () => {
  const event = toClosedCandleEvent(
    bar({ volume: undefined, tickVolume: 37, volumeType: 'TICK_COUNT' }),
    'EURUSD', '1h', 'BiQuote',
  );
  assert.ok(event);
  assert.equal(event.volume, null);
  assert.equal(event.tickVolume, 37);
  assert.equal(event.volumeSource, 'TICK_COUNT');
});

test('rejects invalid OHLC, unsupported intervals and invalid retrieval times', () => {
  assert.equal(toClosedCandleEvent(bar({ high: 98 }), 'BTCUSD', '5m', 'BiQuote'), null);
  assert.equal(toClosedCandleEvent(bar(), 'BTCUSD', '2m', 'BiQuote'), null);
  assert.equal(toClosedCandleEvent(bar(), 'BTCUSD', '5m', 'BiQuote', new Date(Number.NaN)), null);
});

test('does not label an unverified provider as having BiQuote close evidence', () => {
  assert.equal(toClosedCandleEvent(bar(), 'BTCUSD', '5m', 'OtherProvider'), null);
});

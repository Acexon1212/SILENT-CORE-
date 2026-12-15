import test from 'node:test';
import assert from 'node:assert/strict';
import { mapBiQuoteBar } from '../src/feeds/biquote.ts';

test('maps provider-reported volume, tick volume and candle finality without conflating them', () => {
  const bar = mapBiQuoteBar({
    openTime: '2026-12-15T10:00:00Z',
    open: 100,
    high: 105,
    low: 99,
    close: 103,
    volume: 0,
    tickVolume: 412,
    isOpen: false,
  });
  assert.ok(bar);
  assert.equal(bar.volume, 0);
  assert.equal(bar.tickVolume, 412);
  assert.equal(bar.volumeType, 'PROVIDER_REPORTED');
  assert.equal(bar.isClosed, true);
});

test('retains tick volume when provider traded volume is absent', () => {
  const bar = mapBiQuoteBar({
    openTime: 1_765_785_600,
    open: 100,
    high: 105,
    low: 99,
    close: 103,
    tickVolume: 37,
  });
  assert.ok(bar);
  assert.equal(bar.volume, undefined);
  assert.equal(bar.tickVolume, 37);
  assert.equal(bar.volumeType, 'TICK_COUNT');
  assert.equal(bar.isClosed, undefined);
});

test('does not coerce malformed or negative volume values', () => {
  const bar = mapBiQuoteBar({
    openTime: 1_765_785_600,
    open: 100,
    high: 105,
    low: 99,
    close: 103,
    volume: -1,
    tickVolume: '37',
  });
  assert.ok(bar);
  assert.equal(bar.volume, undefined);
  assert.equal(bar.tickVolume, undefined);
  assert.equal(bar.volumeType, 'UNAVAILABLE');
});

test('marks forming and unspecified candles as not confirmed closed', () => {
  const forming = mapBiQuoteBar({
    openTime: 1_765_785_600, open: 100, high: 105, low: 99, close: 103, isOpen: true,
  });
  const unspecified = mapBiQuoteBar({
    openTime: 1_765_785_660, open: 100, high: 105, low: 99, close: 103,
  });
  assert.equal(forming?.isClosed, false);
  assert.equal(unspecified?.isClosed, undefined);
});

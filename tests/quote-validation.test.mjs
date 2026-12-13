import test from 'node:test';
import assert from 'node:assert/strict';
import { mapTick } from '../src/feeds/biquote.ts';

const now = Date.parse('2026-12-13T12:00:00.000Z');
const valid = {
  symbol: 'btcusd', bid: 100, ask: 102, mid: 101,
  timestamp: '2026-12-13T11:59:55.000Z',
};

test('maps a timestamped provider quote and calculates age without inventing freshness', () => {
  const quote = mapTick(valid, now);
  assert.equal(quote.symbol, 'BTCUSD');
  assert.equal(quote.quoteAgeSeconds, 5);
  assert.equal(quote.timestamp, '2026-12-13T11:59:55.000Z');
  assert.equal(quote.stale, false);
});

test('accepts numeric Unix timestamps in seconds or milliseconds', () => {
  assert.equal(mapTick({ ...valid, timestamp: now / 1000 }, now)?.quoteAgeSeconds, 0);
  assert.equal(mapTick({ ...valid, timestamp: now }, now)?.quoteAgeSeconds, 0);
});

test('rejects missing or invalid timestamps instead of assigning local receive time', () => {
  assert.equal(mapTick({ ...valid, timestamp: undefined }, now), null);
  assert.equal(mapTick({ ...valid, timestamp: 'not-a-date' }, now), null);
  assert.equal(mapTick({ ...valid, timestamp: now + 120_000 }, now), null);
});

test('rejects invalid, crossed or internally inconsistent quotes', () => {
  assert.equal(mapTick({ ...valid, bid: 0 }, now), null);
  assert.equal(mapTick({ ...valid, ask: 99 }, now), null);
  assert.equal(mapTick({ ...valid, mid: 105 }, now), null);
  assert.equal(mapTick({ ...valid, bid: Number.NaN }, now), null);
});

test('does not trust negative provider quote ages', () => {
  assert.equal(mapTick({ ...valid, quoteAgeSeconds: -10 }, now)?.quoteAgeSeconds, 5);
});

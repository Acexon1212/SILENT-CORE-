import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CandleCache } from '../src/feeds/bar-cache.ts';

const bar = (time, close = 10) => ({ time, open: close, high: close + 1, low: close - 1, close });

test('persists, orders and updates candles by provider series and timestamp', async () => {
  const cache = new CandleCache(12000, 100, 'silent-core-cache-basic-test');
  await cache.save('BiQuote', 'BTCUSD', '1m', [bar(120), bar(60)]);
  await cache.save('BiQuote', 'BTCUSD', '1m', [bar(120, 12)]);
  const rows = await cache.read('BiQuote', 'BTCUSD', '1m');
  assert.deepEqual(rows.map((row) => row.time), [60, 120]);
  assert.equal(rows[1].close, 12);
  assert.deepEqual(await cache.read('DifferentProvider', 'BTCUSD', '1m'), []);
  cache.close();
});

test('trims each series to its configured retention limit', async () => {
  const cache = new CandleCache(3, 1, 'silent-core-cache-trim-test');
  const rows = Array.from({ length: 5 }, (_, i) => bar(1_000_000 + i * 60));
  await cache.save('BiQuote', 'ETHUSD', '1m', rows);
  const saved = await cache.read('BiQuote', 'ETHUSD', '1m', undefined, undefined, 10);
  assert.equal(saved.length, 3);
  assert.equal(saved[0].time, rows[2].time);
  assert.equal(saved.at(-1).time, rows.at(-1).time);
  cache.close();
});

test('reports unavailable storage instead of silently claiming a cache write', async () => {
  const original = globalThis.indexedDB;
  try {
    delete globalThis.indexedDB;
    const cache = new CandleCache(12000, 100, 'silent-core-cache-unavailable-test');
    await assert.rejects(cache.save('BiQuote', 'BTCUSD', '1m', [bar(60)]), /IndexedDB is unavailable/);
  } finally {
    globalThis.indexedDB = original;
  }
});

test('reclaims oldest records and retries after a quota exception', async () => {
  const cache = new CandleCache(12000, 100, 'silent-core-cache-quota-test');
  await cache.save('BiQuote', 'BTCUSD', '1m', [bar(60), bar(120), bar(180), bar(240), bar(300)]);
  const prototype = IDBObjectStore.prototype;
  const originalPut = prototype.put;
  let failOnce = true;
  prototype.put = function (...args) {
    if (failOnce) {
      failOnce = false;
      throw new DOMException('Simulated storage quota', 'QuotaExceededError');
    }
    return originalPut.apply(this, args);
  };
  try {
    await cache.save('BiQuote', 'BTCUSD', '1m', [bar(360)]);
  } finally {
    prototype.put = originalPut;
  }
  const rows = await cache.read('BiQuote', 'BTCUSD', '1m');
  assert.equal(rows.at(-1).time, 360);
  assert.equal(rows.length, 5);
  assert.equal(rows.some((row) => row.time === 60), false);
  cache.close();
});

test('preserves provider volume and tick-volume metadata in IndexedDB', async () => {
  const cache = new CandleCache(100, 100, 'silent-core-cache-volume-test');
  const source = { ...bar(60), volume: 0, tickVolume: 412, volumeType: 'PROVIDER_REPORTED', isClosed: true };
  await cache.save('BiQuote', 'EURUSD', '1m', [source]);
  const [saved] = await cache.read('BiQuote', 'EURUSD', '1m');
  assert.equal(saved.volume, 0);
  assert.equal(saved.tickVolume, 412);
  assert.equal(saved.volumeType, 'PROVIDER_REPORTED');
  assert.equal(saved.isClosed, true);
  cache.close();
});

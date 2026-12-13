import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CandleCache } from '../src/feeds/bar-cache.ts';

const bar = (time, close = 10) => ({ time, open: close, high: close + 1, low: close - 1, close });

test('persists, orders and updates candles by provider series and timestamp', async () => {
  const cache = new CandleCache();
  await cache.save('Kraken', 'BTCUSD', '1m', [bar(120), bar(60)]);
  await cache.save('Kraken', 'BTCUSD', '1m', [bar(120, 12)]);
  const rows = await cache.read('Kraken', 'BTCUSD', '1m');
  assert.deepEqual(rows.map((row) => row.time), [60, 120]);
  assert.equal(rows[1].close, 12);
  assert.deepEqual(await cache.read('BiQuote', 'BTCUSD', '1m'), []);
  cache.close();
});

test('trims each series to the configured 12,000 candle retention limit', async () => {
  const cache = new CandleCache();
  const rows = Array.from({ length: 12001 }, (_, i) => bar(1_000_000 + i * 60));
  await cache.save('Kraken', 'ETHUSD', '1m', rows);
  const saved = await cache.read('Kraken', 'ETHUSD', '1m', undefined, undefined, 13000);
  assert.equal(saved.length, 12000);
  assert.equal(saved[0].time, rows[1].time);
  assert.equal(saved.at(-1).time, rows.at(-1).time);
  cache.close();
});

test('reports unavailable storage instead of silently claiming a cache write', async () => {
  const original = globalThis.indexedDB;
  try {
    delete globalThis.indexedDB;
    const cache = new CandleCache();
    await assert.rejects(cache.save('Kraken', 'BTCUSD', '1m', [bar(60)]), /IndexedDB is unavailable/);
  } finally {
    globalThis.indexedDB = original;
  }
});

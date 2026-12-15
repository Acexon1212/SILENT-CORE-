import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeBars } from '../src/feeds/data-quality.js';

const bar=(time,open=10,high=12,low=9,close=11)=>({time,open,high,low,close});
test('sorts bars and removes duplicate timestamps deterministically',()=>{
  const result=sanitizeBars([bar(180),bar(60),bar(60,10,13,8,12)],'1m',240000);
  assert.deepEqual(result.bars.map(x=>x.time),[60,180]);
  assert.equal(result.report.duplicates,1);
  assert.equal(result.report.quality,'CHECK');
});
test('rejects malformed OHLC candles',()=>{
  const result=sanitizeBars([bar(60),bar(120,10,8,9,11),null],'1m',240000);
  assert.equal(result.report.rejected,2);
  assert.equal(result.bars.length,1);
});
test('counts missing intervals without inventing candles',()=>{
  const result=sanitizeBars([bar(60),bar(240)],'1m',300000);
  assert.equal(result.report.gaps,2);
  assert.deepEqual(result.bars.map(x=>x.time),[60,240]);
});
test('returns EMPTY for empty data and supports unknown intervals',()=>{
  assert.equal(sanitizeBars([],'1m').report.quality,'EMPTY');
  const result=sanitizeBars([bar(100),bar(200)],'custom');
  assert.equal(result.report.intervalSeconds,null);
  assert.equal(result.report.gaps,0);
});

test('does not count FX weekend closure as missing market candles',()=>{
  const friday = Math.floor(Date.parse('2026-12-11T20:00:00Z')/1000);
  const monday = Math.floor(Date.parse('2026-12-14T00:00:00Z')/1000);
  const result = sanitizeBars([bar(friday),bar(monday)],'1h',Date.parse('2026-12-14T00:05:00Z'),{symbol:'EURUSD'});
  assert.equal(result.report.gaps,3);
});

test('preserves provider volume, tick count and explicit candle finality',()=>{
  const source = {
    ...bar(60),
    volume: 0,
    tickVolume: 412,
    volumeType: 'PROVIDER_REPORTED',
    isClosed: true,
  };
  const result = sanitizeBars([source], '1m', 120000);
  assert.equal(result.bars[0].volume, 0);
  assert.equal(result.bars[0].tickVolume, 412);
  assert.equal(result.bars[0].volumeType, 'PROVIDER_REPORTED');
  assert.equal(result.bars[0].isClosed, true);
});

test('does not invent finality or accept invalid optional volume metadata',()=>{
  const source = {
    ...bar(60),
    volume: -1,
    tickVolume: Number.NaN,
    volumeType: 'FAKE',
  };
  const result = sanitizeBars([source], '1m', 120000);
  assert.equal(result.bars[0].volume, undefined);
  assert.equal(result.bars[0].tickVolume, undefined);
  assert.equal(result.bars[0].volumeType, undefined);
  assert.equal(result.bars[0].isClosed, undefined);
});

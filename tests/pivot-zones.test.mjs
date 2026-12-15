import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPivotMap } from '../src/analysis/pivot-zones.js';

const day = 86400;
function candle(time, high, low, close = (high + low) / 2) {
  return { time, open: close, high, low, close, isClosed: true };
}
function sampleDays() {
  const start = Date.UTC(2026, 0, 5) / 1000; // Monday UTC
  return Array.from({ length: 21 }, (_, i) => candle(start + i * day, 110 + i, 90 + i, 100 + i));
}

test('daily and weekly pivots use only prior completed UTC periods', () => {
  const bars = sampleDays();
  const asOf = bars[14].time + day / 2;
  const result = buildPivotMap(bars, asOf, { currentPrice: 120 });
  assert.equal(result.ready, true);
  assert.equal(result.daily.sourcePeriod, '2026-01-18');
  assert.equal(result.weekly.sourcePeriod, '2026-01-12');
  assert.equal(result.bias, 'BULLISH_ABOVE_DAILY_P');
  assert.equal(result.daily.confirmed, true);
});

test('missing closed-candle evidence is rejected rather than silently used', () => {
  const bars = sampleDays().map((bar) => ({ ...bar, isClosed: false }));
  const result = buildPivotMap(bars, Date.UTC(2026, 0, 20) / 1000);
  assert.equal(result.ready, false);
  assert.match(result.reason, /closed daily candles/);
});

test('requires both a prior daily and weekly period', () => {
  const bars = sampleDays().slice(0, 4);
  const result = buildPivotMap(bars, bars.at(-1).time + day);
  assert.equal(result.ready, false);
  assert.match(result.reason, /daily and weekly/);
});

test('overlap zones only pair daily and weekly levels within explicit tolerance', () => {
  const bars = sampleDays();
  const result = buildPivotMap(bars, bars.at(-1).time + day, { overlapTolerancePct: 1 });
  assert.ok(result.zones.length > 0);
  assert.ok(result.zones.every((zone) => zone.levels[0].period !== zone.levels[1].period));
  assert.ok(result.zones.every((zone) => zone.low <= zone.midpoint && zone.midpoint <= zone.high));
});

test('invalid timestamp is rejected', () => {
  assert.throws(() => buildPivotMap(sampleDays(), Number.NaN), /asOf/);
});

test('rejects an incomplete prior weekly source period',()=>{
  const bars=sampleDays();
  const priorWeek=bars.filter((bar)=>bar.time>=Date.UTC(2026,0,12)/1000&&bar.time<Date.UTC(2026,0,19)/1000);
  const incomplete=bars.filter((bar)=>!priorWeek.includes(bar)||bar.time<Date.UTC(2026,0,15)/1000);
  const result=buildPivotMap(incomplete,Date.UTC(2026,0,20)/1000,{minimumWeeklyCandles:5});
  assert.equal(result.ready,false);
  assert.match(result.reason,/weekly pivot period has only 3\/5/);
});

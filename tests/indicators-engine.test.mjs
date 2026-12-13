import test from 'node:test';
import assert from 'node:assert/strict';
import { sma, ema, rsi, macd, bollinger, atr, detectPivots, detectFairValueGaps, detectInverseFairValueGaps, detectBalancedPriceRanges, detectDisplacement, detectOptimalTradeEntry, detectSessionLevels, detectPreviousPeriodLevels, premiumDiscount, buildAnalysisSnapshot } from '../src/indicators/engine.js';
const bars = Array.from({length:100},(_,i)=>{const close=100+i*.4+Math.sin(i/3)*2;return {time:i*60,open:close-.3,high:close+1,low:close-1,close,volume:100+i};});
test('SMA and EMA produce null warmup and finite values',()=>{assert.equal(sma([1,2,3,4],3)[1],null);assert.equal(sma([1,2,3,4],3)[3],3);assert.equal(ema([1,2,3,4],3)[1],null);assert.ok(Number.isFinite(ema([1,2,3,4],3)[3]));});
test('RSI handles gains, losses and flat series',()=>{assert.equal(rsi(Array(20).fill(5),14).at(-1),50);assert.equal(rsi(Array.from({length:20},(_,i)=>i),14).at(-1),100);assert.equal(rsi(Array.from({length:20},(_,i)=>20-i),14).at(-1),0);});
test('MACD and Bollinger outputs are aligned to input length',()=>{assert.equal(macd(bars.map(b=>b.close)).histogram.length,bars.length);const bb=bollinger(bars.map(b=>b.close));assert.equal(bb.upper.length,bars.length);assert.ok(bb.upper.at(-1)>bb.lower.at(-1));});
test('ATR is non-negative and pivots require right-side confirmation',()=>{assert.ok(atr(bars,14).at(-1)>=0);const p=detectPivots(bars,2,2);assert.ok(p.highs.every(x=>x.index<=bars.length-3));});
test('FVG detection records direction and mitigation state',()=>{const sample=[{time:0,open:10,high:11,low:9,close:10},{time:60,open:10,high:12,low:10,close:11},{time:120,open:13,high:15,low:13,close:14},{time:180,open:13,high:14,low:10,close:11}];const gaps=detectFairValueGaps(sample);assert.equal(gaps[0].direction,'bullish');assert.equal(gaps[0].mitigated,true);});
test('premium/discount range is derived from supplied bars',()=>{const result=premiumDiscount(bars,20);assert.equal(result.high,Math.max(...bars.slice(-20).map(b=>b.high)));assert.ok(['premium','discount','equilibrium'].includes(result.zone));});
test('analysis snapshot rejects empty history and exposes technical/institutional layers',()=>{assert.equal(buildAnalysisSnapshot([]).ready,false);const result=buildAnalysisSnapshot(bars);assert.equal(result.bars,100);assert.equal(result.ready,true);assert.ok('rsi14'in result.technical);assert.ok(Array.isArray(result.institutional.fairValueGaps));});

test('inverse FVG confirms only after a close crosses the original gap',()=>{
  const sample=[
    {time:0,open:10,high:11,low:9,close:10},
    {time:60,open:10,high:12,low:10,close:11},
    {time:120,open:13,high:15,low:13,close:14},
    {time:180,open:10.5,high:11,low:9.5,close:10},
  ];
  const zones=detectInverseFairValueGaps(sample);
  assert.equal(zones.length,1);assert.equal(zones[0].direction,'bearish');assert.equal(zones[0].formedAt,180);
});
test('displacement requires ATR expansion and a directional close near candle extreme',()=>{
  const sample=Array.from({length:40},(_,i)=>({time:i*60,open:100,high:100.5,low:99.5,close:100.1,volume:10}));
  sample.push({time:2400,open:100,high:104,low:99.8,close:103.9,volume:20});
  const events=detectDisplacement(sample,{atrPeriod:5,multiplier:1,minBodyRatio:0.65});
  assert.ok(events.some(x=>x.time===2400&&x.direction==='bullish'));
});
test('OTE zone uses the latest confirmed swing and returns ordered boundaries',()=>{
  const sample=Array.from({length:30},(_,i)=>({time:i*60,open:100,high:101,low:99,close:100,volume:1}));
  sample[10]={time:600,open:100,high:101,low:95,close:96,volume:1};
  sample[20]={time:1200,open:105,high:110,low:104,close:109,volume:1};
  const ote=detectOptimalTradeEntry(sample,{left:2,right:2});
  assert.ok(ote);assert.equal(ote.direction,'bullish');assert.ok(ote.high>ote.low);
});
test('session and previous-day levels aggregate only supplied UTC bars',()=>{
  const day=86400;
  const sample=[
    {time:day+3600,open:10,high:12,low:9,close:11},
    {time:day+7200,open:11,high:13,low:10,close:12},
    {time:day+day+3600,open:12,high:14,low:11,close:13},
  ];
  const sessions=detectSessionLevels(sample,{sessions:[{name:'ASIA',startHour:0,endHour:8}]});
  assert.equal(sessions.length,2);assert.equal(sessions[0].high,13);
  const levels=detectPreviousPeriodLevels(sample,'day');
  assert.equal(levels.length,1);assert.equal(levels[0].high,13);assert.equal(levels[0].low,9);
});
test('snapshot exposes advanced institutional event collections',()=>{
  const result=buildAnalysisSnapshot(bars);
  assert.ok(Array.isArray(result.institutional.inverseFairValueGaps));
  assert.ok(Array.isArray(result.institutional.balancedPriceRanges));
  assert.ok(Array.isArray(result.institutional.displacement));
  assert.ok(Array.isArray(result.institutional.sessions));
  assert.ok(Array.isArray(result.institutional.previousWeekLevels));
});

test('balanced price range requires opposing gaps and marks mitigation only on a zone return',()=>{
  const sample=[
    {time:0,open:10,high:11,low:9,close:10},
    {time:60,open:10,high:12,low:10,close:11},
    {time:120,open:14,high:15,low:13,close:14},
    {time:180,open:13,high:14,low:12.5,close:13},
    {time:240,open:11,high:12,low:10,close:11},
    {time:300,open:11.5,high:12.5,low:11,close:12.2},
  ];
  const ranges=detectBalancedPriceRanges(sample);
  assert.ok(ranges.length>0);assert.equal(ranges[0].low,12);assert.equal(ranges[0].high,13);
  assert.equal(ranges[0].mitigated,true);
});

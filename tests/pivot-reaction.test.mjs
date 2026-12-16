import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzePivotReaction } from '../src/analysis/pivot-reaction.js';

const now=Date.UTC(2026,5,15,12)/1000;
function barsFor(closes, lows, highs, opens){
  return closes.map((close,i)=>({time:now-(closes.length-1-i)*300,open:opens?.[i]??close-0.1,high:highs?.[i]??close+0.2,low:lows?.[i]??close-0.2,close,volume:100,isClosed:true}));
}
const levels=[{price:99,period:'DAILY',name:'S1'},{price:100,period:'DAILY',name:'P'},{price:102,period:'WEEKLY',name:'R1'},{price:104,period:'WEEKLY',name:'R2'},{price:106,period:'DAILY',name:'R3'}];
test('missing and stale provider history cannot produce a signal',()=>{
 const missing=analyzePivotReaction({bars:[],levels,asOf:now,contextDirection:'bullish'});
 assert.equal(missing.state,'WAIT'); assert.equal(missing.stage,'UNASSESSED');
 const staleBars=barsFor(Array(30).fill(100),Array(30).fill(99.8),Array(30).fill(100.2));
 const stale=analyzePivotReaction({bars:staleBars,levels,asOf:now+5000,contextDirection:'bullish'});
 assert.equal(stale.state,'WAIT'); assert.equal(stale.stage,'STALE');
});
test('no directional higher-timeframe bias means no setup',()=>{
 const b=barsFor(Array(30).fill(100),Array(30).fill(99.8),Array(30).fill(100.2));
 const r=analyzePivotReaction({bars:b,levels,asOf:now,contextDirection:'neutral'});
 assert.equal(r.stage,'BIAS');
});
test('unclosed candles are excluded',()=>{
 const b=barsFor(Array(30).fill(100),Array(30).fill(99.8),Array(30).fill(100.2));
 b[b.length-1].isClosed=false;
 const r=analyzePivotReaction({bars:b,levels,asOf:now,contextDirection:'bullish'});
 assert.equal(r.state,'WAIT');
});
test('no pivot arrival reports waiting for arrival',()=>{
 const closes=Array(30).fill(110), lows=Array(30).fill(109.8), highs=Array(30).fill(110.2);
 const b=barsFor(closes,lows,highs);
 const r=analyzePivotReaction({bars:b,levels,asOf:now,contextDirection:'bullish'});
 assert.equal(r.stage,'WAITING_FOR_ARRIVAL');
});

test('closed rejection at a pivot support can produce a complete long plan',()=>{
 const closes=Array(30).fill(100.4), opens=Array(30).fill(100.3), lows=Array(30).fill(100.2), highs=Array(30).fill(100.6);
 closes[29]=100.5; opens[29]=100.2; lows[29]=99.65; highs[29]=100.6;
 const b=barsFor(closes,lows,highs,opens);
 const r=analyzePivotReaction({bars:b,levels:[{price:99.8},{price:102.5},{price:104},{price:106}],asOf:now,contextDirection:'bullish',intervalSeconds:300});
 assert.equal(r.state,'SIGNAL');
 assert.equal(r.setup.type,'PIVOT_BOUNCE');
 assert.ok(r.plan.entry>r.plan.sl);
 assert.ok(r.plan.tp1>r.plan.entry);
 assert.ok(r.plan.tp2>r.plan.tp1);
 assert.ok(r.pivotScore.score >= 55);
 assert.equal(r.pivotScore.minimumRequired,55);
});
test('volume is explicitly excluded when provider volume semantics are unverified',()=>{
 const closes=Array(30).fill(100.4), opens=Array(30).fill(100.3), lows=Array(30).fill(100.2), highs=Array(30).fill(100.6);
 closes[29]=100.5; opens[29]=100.4; lows[29]=99.75; highs[29]=100.6;
 const r=analyzePivotReaction({bars:barsFor(closes,lows,highs,opens),levels:[{price:99.8},{price:102.5},{price:104}],asOf:now,contextDirection:'bullish',volumeReliable:false});
 assert.equal(r.state,'SIGNAL');
 assert.equal(r.volume.available,false);
 assert.ok(r.pivotScore.score >= 55);
 assert.match(r.volume.reason,/not independently verified/);
});

test('decisive closed breakout followed by a holding retest can qualify',()=>{
 const closes=Array(30).fill(100.8),opens=Array(30).fill(100.7),lows=Array(30).fill(100.6),highs=Array(30).fill(101.0);
 opens[28]=100.8;closes[28]=101.5;lows[28]=100.75;highs[28]=101.6;
 opens[29]=101.1;closes[29]=101.3;lows[29]=101.0;highs[29]=101.4;
 const r=analyzePivotReaction({bars:barsFor(closes,lows,highs,opens),levels:[{price:99},{price:100},{price:101},{price:103},{price:105}],asOf:now,contextDirection:'bullish',intervalSeconds:300});
 assert.equal(r.state,'SIGNAL',`${r.stage}: ${r.reason}`);
 assert.equal(r.setup.type,'BREAKOUT_RETEST');
 assert.ok(r.plan.tp1>r.plan.entry);
});

test('macro daily and weekly pivots cannot trigger a fast setup without local pivots',()=>{
 const closes=Array(30).fill(100.4), opens=Array(30).fill(100.3), lows=Array(30).fill(100.2), highs=Array(30).fill(100.6);
 closes[29]=100.5;opens[29]=100.2;lows[29]=99.65;highs[29]=100.6;
 const result=analyzePivotReaction({
  bars:barsFor(closes,lows,highs,opens),
  levels:[
   {price:99,period:'DAILY',name:'S1'},
   {price:102,period:'WEEKLY',name:'R1'},
   {price:104,period:'DAILY',name:'R2'},
  ],
  primaryPeriod:'INTRADAY_15M',asOf:now,contextDirection:'bullish',intervalSeconds:300,
 });
 assert.equal(result.state,'WAIT');
 assert.equal(result.stage,'LEVELS');
 assert.match(result.reason,/macro pivots cannot replace/);
});

test('operative intraday pivot score exposes its five closed-candle components',()=>{
 const closes=Array(30).fill(100.4), opens=Array(30).fill(100.3), lows=Array(30).fill(100.2), highs=Array(30).fill(100.6);
 closes[29]=100.5;opens[29]=100.2;lows[29]=99.65;highs[29]=100.6;
 const result=analyzePivotReaction({
  bars:barsFor(closes,lows,highs,opens),
  levels:[
   {price:99.8,period:'INTRADAY_15M',name:'S1',family:'CLASSIC'},
   {price:99.9,period:'INTRADAY_15M',name:'S1',family:'CAMARILLA'},
   {price:102.5,period:'INTRADAY_15M',name:'R1',family:'CLASSIC'},
   {price:104,period:'DAILY',name:'R1',family:'CLASSIC'},
   {price:106,period:'WEEKLY',name:'R1',family:'CLASSIC'},
  ],
  primaryPeriod:'INTRADAY_15M',asOf:now,contextDirection:'bullish',intervalSeconds:300,
 });
 assert.equal(result.state,'SIGNAL',result.reason);
 assert.equal(result.setup.pivotPeriod,'INTRADAY_15M');
 assert.ok(result.pivotScore.components.excursion >= 0);
 assert.ok(result.pivotScore.components.rejection > 0);
 assert.ok(result.pivotScore.components.failed_extension_reclaim > 0);
 assert.ok(result.pivotScore.components.confirmation_commitment > 0);
 assert.ok(result.pivotScore.components.candle_efficiency > 0);
});

test('distinct intraday and daily/weekly pivot periods strengthen the reaction score', () => {
  const closes = Array(30).fill(100.4);
  const opens = Array(30).fill(100.3);
  const lows = Array(30).fill(100.2);
  const highs = Array(30).fill(100.6);
  closes[29] = 100.5;
  opens[29] = 100.2;
  lows[29] = 99.65;
  highs[29] = 100.6;
  const result = analyzePivotReaction({
    bars: barsFor(closes, lows, highs, opens),
    levels: [
      { price: 99.8, period: 'INTRADAY_15M', name: 'S1', family: 'CLASSIC' },
      { price: 99.85, period: 'INTRADAY_15M', name: 'S1', family: 'CAMARILLA' },
      { price: 99.9, period: 'INTRADAY_15M', name: 'S1', family: 'WOODIE' },
      { price: 100.1, period: 'INTRADAY_5M', name: 'S1', family: 'CLASSIC' },
      { price: 100.2, period: 'INTRADAY_1H', name: 'S1', family: 'CLASSIC' },
      { price: 100.05, period: 'DAILY', name: 'S1', family: 'CLASSIC' },
      { price: 100.0, period: 'WEEKLY', name: 'S1', family: 'CLASSIC' },
      { price: 102.5, period: 'INTRADAY_15M', name: 'R1', family: 'CLASSIC' },
      { price: 104, period: 'DAILY', name: 'R1', family: 'CLASSIC' },
    ],
    primaryPeriod: 'INTRADAY_15M',
    asOf: now,
    contextDirection: 'bullish',
    intervalSeconds: 300,
  });
  assert.equal(result.state, 'SIGNAL', result.reason);
  assert.equal(result.setup.pivotPeriod, 'INTRADAY_15M');
  assert.deepEqual(
    result.pivotScore.confluence.other_intraday_periods,
    ['INTRADAY_1H', 'INTRADAY_5M'],
  );
  assert.deepEqual(
    result.pivotScore.confluence.macro_periods,
    ['DAILY', 'WEEKLY'],
  );
  assert.ok(result.pivotScore.confluence.score_breakdown.operative_family_alignment > 0);
  assert.ok(result.pivotScore.confluence.score_breakdown.other_intraday_alignment > 0);
  assert.ok(result.pivotScore.confluence.score_breakdown.daily_weekly_alignment > 0);
  const breakdownTotal = Object.values(result.pivotScore.confluence.score_breakdown)
    .reduce((total, value) => total + value, 0);
  assert.ok(Math.abs(breakdownTotal - result.pivotScore.score) < 1e-9);
});



test('a pivot touch several candles ago cannot trigger a new bounce away from the zone',()=>{
 const closes=Array(30).fill(100.4), opens=Array(30).fill(100.3), lows=Array(30).fill(100.2), highs=Array(30).fill(100.6);
 // Price visited the support zone earlier in the recent window, then moved away.
 lows[25]=99.65;
 // The latest candle is bullish with a lower wick, but it does not touch the pivot zone.
 opens[29]=100.6; closes[29]=100.8; lows[29]=100.3; highs[29]=101.0;
 const result=analyzePivotReaction({
  bars:barsFor(closes,lows,highs,opens),
  levels:[{price:99.8},{price:102.5},{price:104},{price:106}],
  asOf:now,contextDirection:'bullish',intervalSeconds:300,
 });
 assert.equal(result.state,'WAIT');
 assert.equal(result.stage,'ZONE_ARRIVED');
 assert.match(result.reason,/no closed-candle bounce or breakout-retest trigger/);
});


test('closed rejection at a pivot resistance can produce a complete short plan',()=>{
 const closes=Array(30).fill(99.6), opens=Array(30).fill(99.7), lows=Array(30).fill(99.4), highs=Array(30).fill(99.8);
 closes[29]=99.5; opens[29]=99.8; lows[29]=99.4; highs[29]=100.35;
 const result=analyzePivotReaction({
  bars:barsFor(closes,lows,highs,opens),
  levels:[{price:100.2},{price:98},{price:96},{price:94}],
  asOf:now,contextDirection:'bearish',intervalSeconds:300,
 });
 assert.equal(result.state,'SIGNAL',result.reason);
 assert.equal(result.setup.type,'PIVOT_BOUNCE');
 assert.ok(result.plan.sl>result.plan.entry);
 assert.ok(result.plan.entry>result.plan.tp1);
 assert.ok(result.plan.tp1>result.plan.tp2);
 assert.ok(result.pivotScore.score>=55);
});

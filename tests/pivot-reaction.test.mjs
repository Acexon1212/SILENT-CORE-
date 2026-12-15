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
 closes[29]=100.5; opens[29]=100.4; lows[29]=99.75; highs[29]=100.6;
 const b=barsFor(closes,lows,highs,opens);
 const r=analyzePivotReaction({bars:b,levels:[{price:99.8},{price:102.5},{price:104},{price:106}],asOf:now,contextDirection:'bullish',intervalSeconds:300});
 assert.equal(r.state,'SIGNAL');
 assert.equal(r.setup.type,'PIVOT_BOUNCE');
 assert.ok(r.plan.entry>r.plan.sl);
 assert.ok(r.plan.tp1>r.plan.entry);
 assert.ok(r.plan.tp2>r.plan.tp1);
});
test('volume is explicitly excluded when provider volume semantics are unverified',()=>{
 const closes=Array(30).fill(100.4), opens=Array(30).fill(100.3), lows=Array(30).fill(100.2), highs=Array(30).fill(100.6);
 closes[29]=100.5; opens[29]=100.4; lows[29]=99.75; highs[29]=100.6;
 const r=analyzePivotReaction({bars:barsFor(closes,lows,highs,opens),levels:[{price:99.8},{price:102.5},{price:104}],asOf:now,contextDirection:'bullish',volumeReliable:false});
 assert.equal(r.state,'SIGNAL');
 assert.equal(r.volume.available,false);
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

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

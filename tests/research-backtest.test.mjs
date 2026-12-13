import test from 'node:test';
import assert from 'node:assert/strict';
import { runEmaCrossoverResearch } from '../src/research/backtest.ts';

const config = { fastLength: 8, slowLength: 21, initialCapital: 10_000, feeBps: 10, spreadBps: 5, slippageBps: 5 };
function fixture(count = 300) {
  return Array.from({length:count},(_,i)=>{
    const close=100+Math.sin(i/13)*8+i*0.02;
    return {time:1_700_000_000+i*300,open:close-0.1,high:close+1,low:close-1,close,volume:100+i};
  });
}

test('backtest uses chronological development, validation and untouched test ranges',()=>{
 const result=runEmaCrossoverResearch(fixture(),config);
 assert.equal(result.totalBars,300);
 assert.equal(result.splits.development.bars,180);
 assert.equal(result.splits.validation.bars,60);
 assert.equal(result.splits.test.bars,60);
 assert.ok(Number.isFinite(result.splits.test.netReturnPct));
 assert.equal(result.splits.test.trades,result.splits.test.tradesLog.length);
 assert.ok(result.splits.test.equityCurve.length >= result.splits.test.bars);
 assert.equal(result.splits.test.equityCurve.at(-1).equity,result.splits.test.finalEquity);
 assert.equal(result.splits.test.drawdownCurve.length,result.splits.test.equityCurve.length);
 assert.equal(result.walkForward.length,3);
 assert.ok(result.walkForward.every((fold)=>fold.bars>=20));
 assert.equal(result.assumptions.some(x=>x.includes('no parameter optimization')),true);
});

test('rejects impossible parameters, excessive costs and insufficient history',()=>{
 assert.throws(()=>runEmaCrossoverResearch(fixture(),{...config,fastLength:21}),/EMA lengths/);
 assert.throws(()=>runEmaCrossoverResearch(fixture(),{...config,feeBps:501}),/cost assumptions/);
 assert.throws(()=>runEmaCrossoverResearch(fixture(80),config),/At least/);
});

test('does not create trades from malformed candles',()=>{
 const bars=fixture().map((bar,i)=>i%4===0?{...bar,high:bar.low-1}:bar);
 const result=runEmaCrossoverResearch(bars,config);
 assert.equal(result.totalBars,225);
});

test('zero-trade segments report undefined profit factor, not zero',()=>{
 const rising=Array.from({length:300},(_,i)=>{
  const close=100+i*0.25;
  return {time:1_700_000_000+i*3600,open:close-0.1,high:close+0.2,low:close-0.2,close,volume:10};
 });
 const result=runEmaCrossoverResearch(rising,config);
 assert.equal(result.splits.test.trades,0);
 assert.equal(result.splits.test.profitFactor,null);
 assert.equal(result.splits.development.profitFactor,null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMultiTimeframeConfluence } from '../src/analysis/confluence.js';

function snapshot(direction='bullish') {
  const bullish = direction === 'bullish';
  return {
    ready:true, close: bullish ? 110 : 90, lastTime: 100000,
    technical:{ema20:bullish?108:92,ema50:bullish?105:95,rsi14:bullish?60:40,macdHistogram:bullish?1:-1},
    institutional:{
      structure:{bias:direction,latest:{type:'BOS'}},
      liquiditySweeps:[{direction,time:99900,confirmed:true}],
      displacement:[{direction,time:99950,confirmed:true}],
      fairValueGaps:[],inverseFairValueGaps:[],orderBlocks:[],
    },
  };
}
test('requires all four timeframes and never promotes incomplete data',()=>{
  const result=buildMultiTimeframeConfluence({'4h':snapshot(),'1h':snapshot(),'15m':snapshot()});
  assert.equal(result.state,'WAIT');assert.equal(result.readyTimeframes,3);
});
test('aligned higher and lower timeframes can qualify only with sufficient evidence',()=>{
  const data={'4h':snapshot(),'1h':snapshot(),'15m':snapshot(),'5m':snapshot()};
  const result=buildMultiTimeframeConfluence(data);
  assert.equal(result.state,'ALIGNED');assert.equal(result.direction,'bullish');
  assert.ok(result.bullishPercent>=65);
});
test('lower timeframe disagreement blocks a setup',()=>{
  const data={'4h':snapshot(),'1h':snapshot(),'15m':snapshot(),'5m':snapshot('bearish')};
  const result=buildMultiTimeframeConfluence(data);
  assert.equal(result.state,'WAIT');assert.match(result.reason,/Conflicting|not aligned/);
});
test('neutral evidence remains WAIT rather than inventing a direction',()=>{
  const neutral=snapshot();neutral.technical.ema20=neutral.technical.ema50=neutral.close;
  neutral.technical.rsi14=50;neutral.technical.macdHistogram=0;neutral.institutional.structure.bias='neutral';
  neutral.institutional.liquiditySweeps=[];neutral.institutional.displacement=[];
  const result=buildMultiTimeframeConfluence({'4h':neutral,'1h':neutral,'15m':neutral,'5m':neutral});
  assert.equal(result.state,'WAIT');assert.equal(result.direction,'neutral');
});

test('a neutral lower timeframe cannot be treated as confirmation',()=>{
  const mixed=snapshot();
  mixed.technical.ema20=mixed.close; mixed.technical.ema50=mixed.close;
  mixed.technical.rsi14=50; mixed.technical.macdHistogram=0;
  mixed.institutional.structure.bias='neutral';
  mixed.institutional.liquiditySweeps=[]; mixed.institutional.displacement=[];
  const result=buildMultiTimeframeConfluence({'4h':snapshot(),'1h':snapshot(),'15m':snapshot(),'5m':mixed});
  assert.equal(result.state,'WAIT');assert.match(result.reason,/confirmation/);
});

test('classic intraday requires exactly 1H context, 15M structure and 5M execution',()=>{
  const data={'1h':snapshot(),'15m':snapshot(),'5m':snapshot(),'4h':undefined,'1d':undefined};
  const result=buildMultiTimeframeConfluence(data,{timeframes:['1h','15m','5m'],contextTimeframes:['1h'],confirmationTimeframes:['15m','5m']});
  assert.equal(result.state,'ALIGNED');
  assert.deepEqual(result.rows.map(row=>row.timeframe),['1h','15m','5m']);
  assert.equal(result.rows[0].role,'CONTEXT');
});
test('fast preset can qualify on 1H context and 5M execution without D1 or 4H',()=>{
  const result=buildMultiTimeframeConfluence({'1h':snapshot(),'5m':snapshot()},{timeframes:['1h','5m'],contextTimeframes:['1h'],confirmationTimeframes:['5m']});
  assert.equal(result.state,'ALIGNED');
  assert.equal(result.totalTimeframes,2);
});
test('fast preset waits when its selected 1M execution history is missing',()=>{
  const result=buildMultiTimeframeConfluence({'15m':snapshot()},{timeframes:['15m','1m'],contextTimeframes:['15m'],confirmationTimeframes:['1m']});
  assert.equal(result.state,'WAIT');
  assert.equal(result.readyTimeframes,1);
});
test('slower intraday accepts 4H context and 30M setup without requiring 1H or 15M',()=>{
  const result=buildMultiTimeframeConfluence({'4h':snapshot(),'30m':snapshot()},{timeframes:['4h','30m'],contextTimeframes:['4h'],confirmationTimeframes:['30m']});
  assert.equal(result.state,'ALIGNED');
  assert.deepEqual(result.rows.map(row=>row.timeframe),['4h','30m']);
});

test('classic preset blocks stale 1H context history',()=>{
  const stale={...snapshot(),ready:false,reason:'1H history stale'};
  const result=buildMultiTimeframeConfluence({'1h':stale,'15m':snapshot(),'5m':snapshot()},{timeframes:['1h','15m','5m'],contextTimeframes:['1h'],confirmationTimeframes:['15m','5m']});
  assert.equal(result.state,'WAIT');
  assert.match(result.rows[0].reason,/stale/i);
});
test('fast preset blocks stale 1M execution history',()=>{
  const stale={...snapshot(),ready:false,reason:'1M provider feed stale'};
  const result=buildMultiTimeframeConfluence({'15m':snapshot(),'1m':stale},{timeframes:['15m','1m'],contextTimeframes:['15m'],confirmationTimeframes:['1m']});
  assert.equal(result.state,'WAIT');
  assert.match(result.rows[1].reason,/stale/i);
});
test('slower intraday blocks missing 30M setup candles',()=>{
  const result=buildMultiTimeframeConfluence({'1d':snapshot()},{timeframes:['1d','30m'],contextTimeframes:['1d'],confirmationTimeframes:['30m']});
  assert.equal(result.state,'WAIT');
  assert.equal(result.readyTimeframes,1);
});
test('slower intraday blocks stale 4H context even when 15M is fresh',()=>{
  const stale={...snapshot(),ready:false,reason:'4H candles stale'};
  const result=buildMultiTimeframeConfluence({'4h':stale,'15m':snapshot()},{timeframes:['4h','15m'],contextTimeframes:['4h'],confirmationTimeframes:['15m']});
  assert.equal(result.state,'WAIT');
  assert.match(result.rows[0].reason,/stale/i);
});

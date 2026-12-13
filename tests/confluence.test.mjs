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

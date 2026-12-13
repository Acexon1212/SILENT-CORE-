import test from 'node:test';
import assert from 'node:assert/strict';
import { rankMarketScanRows } from '../src/analysis/market-scanner.js';

const aligned = { state:'ALIGNED', direction:'bullish', readyTimeframes:4, bullishPercent:78, bearishPercent:22, rows:['4h','1h','15m','5m'].map(timeframe=>({timeframe,ready:true,direction:'bullish'})) };
test('scanner ranks fully aligned rows ahead of WAIT rows by evidence agreement',()=>{
 const rows=rankMarketScanRows([{symbol:'ETHUSD',market:'CRYPTO',result:{...aligned,bullishPercent:71}},{symbol:'EURUSD',market:'FX',result:{...aligned,bullishPercent:82}},{symbol:'SOLUSD',market:'CRYPTO',result:{...aligned,readyTimeframes:3}}]);
 assert.deepEqual(rows.map(row=>row.symbol),['EURUSD','ETHUSD','SOLUSD']);
 assert.equal(rows[2].state,'WAIT'); assert.equal(rows[2].evidencePercent,null);
});
test('missing provider result remains WAIT with four unready timeframe rows',()=>{
 const [row]=rankMarketScanRows([{symbol:'XAUUSD',market:'METALS',result:null,error:'history unavailable'}]);
 assert.equal(row.state,'WAIT'); assert.equal(row.direction,'neutral'); assert.equal(row.timeframes.length,4); assert.equal(row.provider,'BIQUOTE');
});

test('scanner preserves explicit provider metadata instead of guessing from asset class',()=>{
 const [row]=rankMarketScanRows([{symbol:'BTCUSD',market:'CRYPTO',provider:'KRAKEN SPOT',result:null,error:'history unavailable'}]);
 assert.equal(row.provider,'KRAKEN SPOT');
});

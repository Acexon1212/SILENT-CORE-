import test from 'node:test';
import assert from 'node:assert/strict';
import { rankMarketScanRows } from '../src/analysis/market-scanner.js';

const aligned = { state:'ALIGNED', direction:'bullish', readyTimeframes:4, bullishPercent:78, bearishPercent:22, rows:['4h','1h','15m','5m'].map(timeframe=>({timeframe,ready:true,direction:'bullish'})) };
test('scanner ranks fully aligned rows ahead of WAIT rows by evidence agreement',()=>{
 const rows=rankMarketScanRows([{symbol:'ETHUSD',market:'CRYPTO',result:{...aligned,bullishPercent:71}},{symbol:'EURUSD',market:'FX',result:{...aligned,bullishPercent:82}},{symbol:'SOLUSD',market:'CRYPTO',result:{...aligned,readyTimeframes:3}}]);
 assert.deepEqual(rows.map(row=>row.symbol),['EURUSD','ETHUSD','SOLUSD']);
 assert.equal(rows[2].state,'WAIT'); assert.equal(rows[2].evidencePercent,78);
 assert.equal(rows[2].evidenceLabel,'BULL 78% · BEAR 22%');
});
test('missing provider result remains WAIT with four unready timeframe rows and a reason',()=>{
 const [row]=rankMarketScanRows([{symbol:'XAUUSD',market:'METALS',result:null,error:'history unavailable'}]);
 assert.equal(row.state,'WAIT'); assert.equal(row.direction,'neutral'); assert.equal(row.timeframes.length,4); assert.equal(row.provider,'BIQUOTE');
 assert.equal(row.reason,'history unavailable');
});
test('a WAIT row retains observed directional bias without becoming qualified',()=>{
 const [row]=rankMarketScanRows([{symbol:'BTCUSD',market:'CRYPTO',result:{...aligned,state:'WAIT',direction:'neutral',readyTimeframes:3,bullishPercent:35,bearishPercent:66,reason:'One timeframe conflicts'}}]);
 assert.equal(row.state,'WAIT'); assert.equal(row.direction,'bearish');
 assert.equal(row.evidencePercent,66); assert.equal(row.reason,'One timeframe conflicts');
});
test('crypto rows default to the sole configured provider',()=>{
 const [row]=rankMarketScanRows([{symbol:'BTCUSD',market:'CRYPTO',result:null,error:'history unavailable'}]);
 assert.equal(row.provider,'BIQUOTE');
});

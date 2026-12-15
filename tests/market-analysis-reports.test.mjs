import test from 'node:test';
import assert from 'node:assert/strict';
import { saveLiveAnalysisReport } from '../src/feeds/market-analysis-reports.ts';

function fakeClient(user=true){
 const calls={row:null,options:null};
 const client={
  auth:{getUser:async()=>({data:{user:user?{id:'owner-1'}:null},error:null})},
  from(table){assert.equal(table,'market_analysis_reports');return {upsert:async(row,options)=>{calls.row=row;calls.options=options;return {error:null};}};}
 };
 return {client,calls};
}
const input={reportKey:'EURUSD|classic|2026-12-15T20:00Z',provider:'BiQuote',symbol:'eurusd',preset:'classic',
 contextTimeframes:['1h'],executionTimeframe:'5m',asOf:1797364800,state:'WAIT',direction:'neutral',
 stage:'WAITING_FOR_ARRIVAL',reason:'No pivot arrival',report:{lastClosedCandle:1797364800,signal:null}};
test('stores an owner-scoped report with idempotent key and actual report payload',async()=>{
 const {client,calls}=fakeClient();
 const result=await saveLiveAnalysisReport(client,input);
 assert.equal(result.saved,true);assert.equal(calls.row.owner_id,'owner-1');
 assert.equal(calls.row.symbol,'EURUSD');assert.equal(calls.row.state,'WAIT');
 assert.deepEqual(calls.options,{onConflict:'owner_id,report_key',ignoreDuplicates:true});
 assert.deepEqual(calls.row.report,input.report);
});
test('does not persist reports without an authenticated user',async()=>{
 const {client,calls}=fakeClient(false);
 const result=await saveLiveAnalysisReport(client,input);
 assert.equal(result.saved,false);assert.equal(calls.row,null);
});

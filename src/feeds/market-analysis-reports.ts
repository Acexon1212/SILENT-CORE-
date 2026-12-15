import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from './database.types';

export type LiveAnalysisReportInput = {
  reportKey:string;
  provider:string;
  symbol:string;
  preset:'classic'|'fast'|'slow';
  contextTimeframes:string[];
  executionTimeframe:'1m'|'5m'|'15m'|'30m'|'1h'|'4h'|'1d';
  asOf:number;
  state:'SIGNAL'|'WAIT';
  direction:'bullish'|'bearish'|'neutral';
  stage:string;
  reason:string;
  report:Record<string,unknown>;
};

export async function saveLiveAnalysisReport(
  client:SupabaseClient<Database>,
  input:LiveAnalysisReportInput,
):Promise<{saved:boolean;reason?:string}> {
  const {data,error:authError}=await client.auth.getUser();
  if(authError) throw authError;
  if(!data.user) return {saved:false,reason:'Sign in to save private analysis reports.'};
  const row={
    owner_id:data.user.id,
    report_key:input.reportKey,
    report_type:'LIVE_PIVOT_ANALYSIS' as const,
    provider:input.provider,
    symbol:input.symbol.toUpperCase(),
    preset:input.preset,
    context_timeframes:input.contextTimeframes,
    execution_timeframe:input.executionTimeframe,
    as_of:new Date(input.asOf*1000).toISOString(),
    state:input.state,
    direction:input.direction,
    stage:input.stage,
    reason:input.reason,
    report:input.report as Json,
  };
  const {error}=await client.from('market_analysis_reports').upsert(row,{onConflict:'owner_id,report_key',ignoreDuplicates:true});
  if(error) throw error;
  return {saved:true};
}

export async function loadLatestLiveAnalysisReports(client:SupabaseClient<Database>,limit=50) {
  const {data,error}=await client.from('market_analysis_reports')
    .select('*').order('created_at',{ascending:false}).limit(Math.max(1,Math.min(100,limit)));
  if(error) throw error;
  return data ?? [];
}

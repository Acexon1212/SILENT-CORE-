import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
export type LiveAnalysisReportInput = {
  reportKey:string;provider:string;symbol:string;preset:'classic'|'fast'|'slow';contextTimeframes:string[];
  executionTimeframe:'1m'|'5m'|'15m'|'30m'|'1h'|'4h'|'1d';asOf:number;
  state:'SIGNAL'|'WAIT';direction:'bullish'|'bearish'|'neutral';stage:string;reason:string;report:Record<string,unknown>;
};
export function saveLiveAnalysisReport(client:SupabaseClient<Database>,input:LiveAnalysisReportInput):Promise<{saved:boolean;reason?:string}>;
export function loadLatestLiveAnalysisReports(client:SupabaseClient<Database>,limit?:number):Promise<Array<{
  id:string;owner_id:string;report_key:string;report_type:string;provider:string;symbol:string;preset:string;
  context_timeframes:string[];execution_timeframe:string;as_of:string;state:string;direction:string;stage:string;
  reason:string;report:import('./database.types').Json;created_at:string;
}>>;

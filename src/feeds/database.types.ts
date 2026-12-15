export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  public: {
    Tables: {
      market_candles: {
        Row: {
          close: number;
          close_evidence: string;
          closed_at: string;
          created_at: string;
          feed: string;
          high: number;
          id: string;
          idempotency_key: string;
          low: number;
          observed_at: string;
          open: number;
          opened_at: string;
          owner_id: string;
          provider: string;
          symbol: string;
          tick_volume: number | null;
          timeframe: string;
          volume: number | null;
          volume_source: string;
        };
        Insert: {
          close: number;
          close_evidence: string;
          closed_at: string;
          created_at?: string;
          feed: string;
          high: number;
          id?: string;
          idempotency_key: string;
          low: number;
          observed_at: string;
          open: number;
          opened_at: string;
          owner_id: string;
          provider: string;
          symbol: string;
          tick_volume?: number | null;
          timeframe: string;
          volume?: number | null;
          volume_source: string;
        };
        Update: {
          close?: number;
          close_evidence?: string;
          closed_at?: string;
          created_at?: string;
          feed?: string;
          high?: number;
          id?: string;
          idempotency_key?: string;
          low?: number;
          observed_at?: string;
          open?: number;
          opened_at?: string;
          owner_id?: string;
          provider?: string;
          symbol?: string;
          tick_volume?: number | null;
          timeframe?: string;
          volume?: number | null;
          volume_source?: string;
        };
        Relationships: [];
      };
      market_analysis_reports: {
        Row: {
          id:string; owner_id:string; report_key:string; report_type:string; provider:string;
          symbol:string; preset:string; context_timeframes:string[]; execution_timeframe:string;
          as_of:string; state:string; direction:string; stage:string; reason:string; report:Json; created_at:string;
        };
        Insert: {
          id?:string; owner_id:string; report_key:string; report_type:'LIVE_PIVOT_ANALYSIS'; provider:string;
          symbol:string; preset:'classic'|'fast'|'slow'; context_timeframes:string[]; execution_timeframe:string;
          as_of:string; state:'SIGNAL'|'WAIT'; direction:'bullish'|'bearish'|'neutral'; stage:string; reason:string; report:Json; created_at?:string;
        };
        Update: {
          id?:string; owner_id?:string; report_key?:string; report_type?:'LIVE_PIVOT_ANALYSIS'; provider?:string;
          symbol?:string; preset?:'classic'|'fast'|'slow'; context_timeframes?:string[]; execution_timeframe?:string;
          as_of?:string; state?:'SIGNAL'|'WAIT'; direction?:'bullish'|'bearish'|'neutral'; stage?:string; reason?:string; report?:Json; created_at?:string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          display_name?: string | null;
          id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

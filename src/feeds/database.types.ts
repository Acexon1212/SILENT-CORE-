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

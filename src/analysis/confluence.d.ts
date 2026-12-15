import type { AnalysisSnapshot } from '../indicators/engine.js';
export type ConfluenceDirection = 'bullish'|'bearish'|'neutral';
export interface TimeframeConfluence {
  timeframe:string; role?:string; weight:number; ready:boolean; reason?:string; direction:ConfluenceDirection;
  providerCandleCount?:number; providerQuality?:string; latestAgeSeconds?:number|null;
  bullish?:number; bearish?:number; score:number; maxScore:number;
  evidence:Array<{name:string;direction:'bullish'|'bearish';points:number;detail:string}>;
  conflicts:string[];
}
export interface MultiTimeframeConfluence {
  state:'ALIGNED'|'WAIT'; direction:ConfluenceDirection; reason:string;
  bullishPercent:number; bearishPercent:number; readyTimeframes:number; totalTimeframes:number;
  rows:TimeframeConfluence[]; disclaimer:string;
}
export function buildMultiTimeframeConfluence(
  snapshots:Record<string,AnalysisSnapshot|undefined>,
  options?:{timeframes?:string[];contextTimeframes?:string[];confirmationTimeframes?:string[];weights?:Record<string,number>}
):MultiTimeframeConfluence;

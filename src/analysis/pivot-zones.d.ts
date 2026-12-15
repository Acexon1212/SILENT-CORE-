export interface PivotLevelSet {
  period: 'day'|'week';
  sourcePeriod: string;
  sourceHigh: number;
  sourceLow: number;
  sourceClose: number;
  P: number; R1:number; R2:number; R3:number; S1:number; S2:number; S3:number;
  sourceCandleCount:number;
  confirmed: true;
}
export interface PivotMapLevel { period:'DAILY'|'WEEKLY'; name:'P'|'R1'|'R2'|'R3'|'S1'|'S2'|'S3'; price:number }
export interface PivotOverlapZone {
  low:number; high:number; midpoint:number; distancePct:number;
  levels:[PivotMapLevel,PivotMapLevel]; type:'DAILY_WEEKLY_OVERLAP';
}
export interface PivotMapResult {
  ready:boolean; reason?:string; asOf?:number; convention?:string;
  currentPrice?:number|null; bias?:'BULLISH_ABOVE_DAILY_P'|'BEARISH_BELOW_DAILY_P'|'AT_DAILY_PIVOT'|'UNASSESSED';
  daily:PivotLevelSet|null; weekly:PivotLevelSet|null;
  levels:PivotMapLevel[]; zones:PivotOverlapZone[];
}
export function buildPivotMap(
  dailyBars:Array<{time:number;open:number;high:number;low:number;close:number;isClosed?:boolean}>,
  asOf:number,
  options?:{currentPrice?:number;overlapTolerancePct?:number;minimumWeeklyCandles?:number}
):PivotMapResult;

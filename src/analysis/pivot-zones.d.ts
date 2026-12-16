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
export interface PivotMapLevel {
  period: string;
  family: 'CLASSIC'|'FIBONACCI'|'CAMARILLA'|'WOODIE'|'DEMARK';
  name:'P'|'R1'|'R2'|'R3'|'R4'|'S1'|'S2'|'S3'|'S4';
  price:number;
  sourceTimeframe?:string;
  sourcePeriod?:string|null;
  sourceTime?:number|null;
}
export interface PivotOverlapZone {
  low:number; high:number; midpoint:number; distancePct:number;
  levels:[PivotMapLevel,PivotMapLevel]; type:'MULTI_PERIOD_OVERLAP';
}
export interface PivotMapResult {
  ready:boolean; reason?:string; asOf?:number; convention?:string;
  currentPrice?:number|null;
  bias?:'BULLISH_ABOVE_REFERENCE_P'|'BEARISH_BELOW_REFERENCE_P'|'AT_REFERENCE_PIVOT'|'UNASSESSED';
  primaryPeriod?:string|null;
  daily:PivotLevelSet|null; weekly:PivotLevelSet|null;
  intraday?:{
    timeframe:string|null;sourceTime:number;sourceOpen:number;
    sourceHigh:number;sourceLow:number;sourceClose:number;
  }|null;
  intradaySources?:Record<string,{
    timeframe:string;sourceTime:number;sourceOpen:number;
    sourceHigh:number;sourceLow:number;sourceClose:number;
  }>;
  levels:PivotMapLevel[]; zones:PivotOverlapZone[];
}
export function buildPivotMap(
  dailyBars:Array<{time:number;open:number;high:number;low:number;close:number;isClosed?:boolean}>,
  asOf:number,
  options?:{
    currentPrice?:number;overlapTolerancePct?:number;minimumWeeklyCandles?:number;
    intradayBars?:Array<{time:number;open:number;high:number;low:number;close:number;isClosed?:boolean}>;
    intradayTimeframe?:string;
    intradayBarsByTimeframe?:Record<string,Array<{
      time:number;open:number;high:number;low:number;close:number;isClosed?:boolean;
    }>>;
  }
):PivotMapResult;

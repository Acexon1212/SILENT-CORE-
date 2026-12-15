export interface BarQualityReport {
  received:number; accepted:number; rejected:number; duplicates:number; gaps:number;
  latestBarAgeSeconds:number|null; intervalSeconds:number|null;
  quality:'GOOD'|'CHECK'|'POOR'|'EMPTY';
}
export interface SanitizedBar {
  time:number;open:number;high:number;low:number;close:number;
  volume?:number;tickVolume?:number;
  volumeType?:'PROVIDER_REPORTED'|'TICK_COUNT'|'UNAVAILABLE';
  isClosed?:boolean;
}
export interface SanitizedBars { bars:SanitizedBar[]; report:BarQualityReport }
export function sanitizeBars(input:unknown[],interval:string,nowMs?:number,options?:{symbol?:string}):SanitizedBars;

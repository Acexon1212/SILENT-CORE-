export interface BarQualityReport {
  received:number; accepted:number; rejected:number; duplicates:number; gaps:number;
  latestBarAgeSeconds:number|null; intervalSeconds:number|null;
  quality:'GOOD'|'CHECK'|'POOR'|'EMPTY';
}
export interface SanitizedBars { bars:Array<{time:number;open:number;high:number;low:number;close:number}>; report:BarQualityReport }
export function sanitizeBars(input:unknown[],interval:string,nowMs?:number,options?:{symbol?:string}):SanitizedBars;

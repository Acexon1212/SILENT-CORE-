export interface BarQualityReport {
  received: number;
  accepted: number;
  rejected: number;
  duplicates: number;
  gaps: number;
  latestBarAgeSeconds: number | null;
  intervalSeconds: number | null;
  quality: 'GOOD' | 'CHECK' | 'POOR' | 'EMPTY';
}
export interface SanitizedBars { bars: Array<{time:number;open:number;high:number;low:number;close:number}>; report: BarQualityReport }
const INTERVAL_SECONDS: Record<string, number> = {
  '1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400,
};
export function sanitizeBars(input: unknown[], interval: string, nowMs = Date.now()): SanitizedBars {
  const step = INTERVAL_SECONDS[interval] ?? null;
  const unique = new Map<number, {time:number;open:number;high:number;low:number;close:number}>();
  let rejected = 0; let duplicates = 0;
  for (const value of input) {
    if (!value || typeof value !== 'object') { rejected++; continue; }
    const row = value as Record<string, unknown>;
    const {time,open,high,low,close} = row;
    if (![time,open,high,low,close].every((v) => typeof v === 'number' && Number.isFinite(v)) ||
        (time as number) <= 0 || (open as number) <= 0 || (high as number) <= 0 || (low as number) <= 0 || (close as number) <= 0 ||
        (high as number) < Math.max(open as number, close as number) ||
        (low as number) > Math.min(open as number, close as number) ||
        (high as number) < (low as number)) { rejected++; continue; }
    const bar = {time:time as number,open:open as number,high:high as number,low:low as number,close:close as number};
    if (unique.has(bar.time)) duplicates++;
    unique.set(bar.time, bar);
  }
  const bars = [...unique.values()].sort((a,b)=>a.time-b.time);
  let gaps = 0;
  if (step && bars.length > 1) {
    for (let i=1;i<bars.length;i++) {
      const delta = bars[i].time - bars[i-1].time;
      if (delta > step * 1.5) gaps += Math.max(1, Math.round(delta / step) - 1);
    }
  }
  const latestBarAgeSeconds = bars.length ? Math.max(0, Math.floor(nowMs/1000 - bars[bars.length-1].time)) : null;
  const quality: BarQualityReport['quality'] = !bars.length ? 'EMPTY' :
    rejected > 0 || duplicates > 0 || gaps > 0 ? (rejected + duplicates + gaps > Math.max(3, bars.length * 0.1) ? 'POOR' : 'CHECK') : 'GOOD';
  return {bars, report:{received:input.length,accepted:bars.length,rejected,duplicates,gaps,latestBarAgeSeconds,intervalSeconds:step,quality}};
}

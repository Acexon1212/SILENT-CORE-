import { PineTS } from 'pinets';
import { PINE_MAX_BARS, validatePineIndicator } from './policy';

type InputBar = { time: number; open: number; high: number; low: number; close: number; volume?: number };
type Request = { source: string; symbol: string; interval: string; bars: InputBar[] };
type PlotSummary = { name: string; latestValue: number | null; points: number; values: Array<{time:number;value:number|null}> };
type Response = { ok: true; symbol: string; interval: string; bars: number; plots: PlotSummary[]; alerts: number; warnings: string[]; overlay: boolean } |
  { ok: false; error: string };
type WorkerScope = { onmessage: ((event: MessageEvent<Request>) => void) | null; postMessage(message: Response): void };
const scope = globalThis as unknown as WorkerScope;

scope.onmessage = async (event) => {
  try {
    const request = event.data;
    const policy = validatePineIndicator(request.source);
    if (!policy.ok) { scope.postMessage({ ok: false, error: policy.error }); return; }
    if (!Array.isArray(request.bars) || request.bars.length < 30) {
      scope.postMessage({ ok: false, error: 'At least 30 valid provider candles are required.' }); return;
    }
    const bars = request.bars.slice(-PINE_MAX_BARS).filter((bar) =>
      Number.isFinite(bar.time) && [bar.open, bar.high, bar.low, bar.close].every(Number.isFinite) &&
      bar.high >= Math.max(bar.open, bar.close) && bar.low <= Math.min(bar.open, bar.close) && bar.high >= bar.low);
    if (bars.length < 30) { scope.postMessage({ ok: false, error: 'Fewer than 30 valid candles remain after data validation.' }); return; }

    // PineTS expects millisecond timestamps and a volume field. Missing provider
    // volume is preserved as NaN rather than invented as zero.
    const data = bars.map((bar) => ({
      openTime: Math.floor(bar.time * 1000),
      open: bar.open, high: bar.high, low: bar.low, close: bar.close,
      volume: Number.isFinite(bar.volume) ? bar.volume as number : Number.NaN,
    }));
    const engine = new PineTS(data);
    const context = await engine.run(request.source);
    const plotMap = context.plots && typeof context.plots === 'object' ? context.plots as Record<string, { data?: unknown[] }> : {};
    const plots = Object.entries(plotMap).map(([name, series]) => {
      const points = Array.isArray(series?.data) ? series.data : [];
      const values = points.map((point, index) => {
        const row = point && typeof point === 'object' ? point as { time?: unknown; value?: unknown } : { value: point };
        const rawTime = typeof row.time === 'number' ? row.time : bars[index]?.time;
        const time = typeof rawTime === 'number' ? Math.floor(rawTime > 10_000_000_000 ? rawTime / 1000 : rawTime) : Number.NaN;
        const value = typeof row.value === 'number' && Number.isFinite(row.value) ? row.value : null;
        return { time, value };
      }).filter((point) => Number.isFinite(point.time));
      let latestValue: number | null = null;
      for (let i = values.length - 1; i >= 0; i -= 1) {
        if (values[i].value !== null) { latestValue = values[i].value; break; }
      }
      return { name, latestValue, points: values.length, values };
    });
    if (!plots.length) { scope.postMessage({ ok: false, error: 'The script ran but produced no plot() output.' }); return; }
    const alerts = Array.isArray(context.alerts) ? context.alerts.length : 0;
    const warnings = Array.isArray(context.warnings)
      ? context.warnings.map((warning: unknown) => typeof warning === 'string' ? warning : String((warning as { message?: unknown })?.message ?? 'Runtime warning')).slice(0, 20)
      : [];
    const overlay = /\boverlay\s*=\s*true/i.test(request.source);
    scope.postMessage({ ok: true, symbol: request.symbol, interval: request.interval, bars: bars.length, plots, alerts, warnings, overlay });
  } catch (error) {
    scope.postMessage({ ok: false, error: error instanceof Error ? error.message : 'Pine runtime failed.' });
  }
};

export type PinePlotPoint = { time: number; value: number | null };
export type PineOutputPlot = { name: string; latestValue: number | null; points: number; values: PinePlotPoint[] };
export type PineLineSeries = {
  setData(data: readonly { time: number; value: number }[]): void;
  remove(): void;
};
export type PineChartHost = {
  addSeries(type: 'line', options?: { paneIndex?: number }): PineLineSeries;
  panes(): readonly unknown[];
  primaryPaneIndex(): number;
};

export function attachPinePlots(
  chart: PineChartHost,
  plots: readonly PineOutputPlot[],
  previousSeries: readonly PineLineSeries[],
  previousOutputPane: unknown | null,
  overlay: boolean,
): { series: PineLineSeries[]; outputPane: unknown | null } {
  previousSeries.forEach((series) => series.remove());
  const panes = chart.panes();
  const existingOutputPaneIndex = previousOutputPane === null ? -1 : panes.indexOf(previousOutputPane);
  const paneIndex = overlay
    ? chart.primaryPaneIndex()
    : existingOutputPaneIndex >= 0 ? existingOutputPaneIndex : panes.length;
  const series = plots.map((plot) => {
    const line = chart.addSeries('line', { paneIndex });
    line.setData(plot.values.map((point) => ({ time: point.time, value: point.value ?? Number.NaN })));
    return line;
  });
  const outputPane = overlay ? previousOutputPane : chart.panes()[paneIndex] ?? null;
  return { series, outputPane };
}

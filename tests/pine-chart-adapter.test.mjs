import test from 'node:test';
import assert from 'node:assert/strict';
import { attachPinePlots } from '../src/pine/chart-adapter.ts';

function mockChart() {
  const panes = [{}];
  const created = [];
  return {
    panes: () => panes,
    primaryPaneIndex: () => 0,
    created,
    addSeries(_type, options = {}) {
      const paneIndex = options.paneIndex ?? 0;
      while (panes.length <= paneIndex) panes.push({});
      const series = {
        paneIndex,
        data: [],
        removed: false,
        setData(data) { this.data = [...data]; },
        remove() { this.removed = true; },
      };
      created.push(series);
      return series;
    },
  };
}
const plot = (name, overlayValue = 12) => ({
  name, latestValue: overlayValue, points: 2,
  values: [{time:60,value:overlayValue},{time:120,value:null}],
});

test('attaches overlay plots to the chart primary price pane and preserves gaps', () => {
  const chart = mockChart();
  const result = attachPinePlots(chart, [plot('EMA')], [], null, true);
  assert.equal(result.series[0].paneIndex, 0);
  assert.equal(result.series[0].data[0].value, 12);
  assert.equal(Number.isNaN(result.series[0].data[1].value), true);
  assert.equal(chart.panes().length, 1);
});

test('creates and reuses one dedicated oscillator pane, removing prior output series', () => {
  const chart = mockChart();
  const first = attachPinePlots(chart, [plot('RSI')], [], null, false);
  assert.equal(first.series[0].paneIndex, 1);
  assert.equal(chart.panes().length, 2);
  const second = attachPinePlots(chart, [plot('RSI', 55)], first.series, first.outputPane, false);
  assert.equal(first.series[0].removed, true);
  assert.equal(second.series[0].paneIndex, 1);
  assert.equal(chart.panes().length, 2);
});

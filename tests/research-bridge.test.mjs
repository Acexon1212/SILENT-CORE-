import test from 'node:test';
import assert from 'node:assert/strict';
import { assessResearchContext } from '../src/research/analysis-bridge.ts';

function record(trades, overrides = {}) {
  return {
    symbol: 'BTCUSD', interval: '1h', completedAt: 1_800_000_000,
    result: { splits: { test: {
      trades, netReturnPct: 0, buyHoldReturnPct: 0.4, maxDrawdownPct: 0,
    } } },
    ...overrides,
  };
}

test('research context is not carried across symbols or timeframes', () => {
  assert.equal(assessResearchContext(record(12), 'ETHUSD', '1h').matched, false);
  assert.equal(assessResearchContext(record(12), 'BTCUSD', '4h').matched, false);
  assert.equal(assessResearchContext(null, 'BTCUSD', '1h').sampleState, 'NO_MATCH');
});

test('matching zero-trade result remains explicitly inconclusive', () => {
  const result = assessResearchContext(record(0), 'BTCUSD', '1h');
  assert.equal(result.matched, true);
  assert.equal(result.sampleState, 'ZERO_TRADES');
  assert.match(result.explanation, /stayed in cash/);
});

test('matching low-sample and observed results are labelled without validation claims', () => {
  assert.equal(assessResearchContext(record(1), 'BTCUSD', '1h').sampleState, 'LOW_SAMPLE');
  const observed = assessResearchContext(record(10), 'BTCUSD', '1h');
  assert.equal(observed.sampleState, 'OBSERVED');
  assert.match(observed.label, /NOT VALIDATED/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePineIndicator, PINE_MAX_BARS, PINE_MAX_SOURCE_LENGTH } from '../src/pine/policy.ts';

test('accepts versioned Pine indicator declarations', () => {
  assert.deepEqual(validatePineIndicator('//@version=5\nindicator("EMA")\nplot(ta.ema(close, 20))'), { ok: true, version: 5 });
  assert.deepEqual(validatePineIndicator('//@version=6\nindicator("RSI")\nplot(ta.rsi(close, 14))'), { ok: true, version: 6 });
});

test('rejects unversioned scripts, strategies, external imports and secondary data requests', () => {
  assert.equal(validatePineIndicator('indicator("No version")\nplot(close)').ok, false);
  assert.equal(validatePineIndicator('//@version=6\nstrategy("No trades")').ok, false);
  assert.equal(validatePineIndicator('//@version=6\nindicator("Imports")\nimport someone/library/1').ok, false);
  assert.equal(validatePineIndicator('//@version=6\nindicator("MTF")\nplot(request.security(syminfo.tickerid, "1D", close))').ok, false);
  assert.equal(validatePineIndicator('//@version=6\nindicator("External")\nrequest.seed("x", "y", close)').ok, false);
});

test('blocks browser, network, storage and dynamic runtime identifiers outside strings and comments', () => {
  for (const identifier of ['fetch', 'globalThis', 'window', 'document', 'WebSocket', 'indexedDB', 'localStorage', 'eval', 'Function', 'constructor', '__proto__']) {
    const source = '//@version=6\nindicator("Blocked")\nplot(' + identifier + ')';
    assert.equal(validatePineIndicator(source).ok, false, identifier);
  }
  assert.equal(validatePineIndicator('//@version=6\nindicator("String is harmless")\nplot(close, title="fetch and window are labels")').ok, true);
  assert.equal(validatePineIndicator('//@version=6\nindicator("Comment is harmless")\n// fetch and globalThis are disabled identifiers\nplot(close)').ok, true);
});

test('enforces source and history bounds', () => {
  assert.equal(validatePineIndicator('//@version=6\nindicator("Long")\n' + ' '.repeat(PINE_MAX_SOURCE_LENGTH)).ok, false);
  assert.equal(PINE_MAX_BARS, 500);
});

export type PineVersion = 5 | 6;
export type PinePolicyResult = { ok: true; version: PineVersion } | { ok: false; error: string };

export const PINE_MAX_SOURCE_LENGTH = 20_000;
export const PINE_MAX_BARS = 500;

const BLOCKED_RUNTIME_IDENTIFIERS = /\b(?:globalThis|window|document|fetch|XMLHttpRequest|WebSocket|EventSource|Worker|SharedWorker|importScripts|eval|Function|postMessage|indexedDB|localStorage|sessionStorage|caches|navigator|location|process|require|crypto|WebAssembly|setTimeout|setInterval|constructor|prototype|__proto__)\b/i;

export function validatePineIndicator(source: string): PinePolicyResult {
  if (typeof source !== 'string' || !source.trim()) return { ok: false, error: 'Enter a Pine Script indicator first.' };
  if (source.length > PINE_MAX_SOURCE_LENGTH) return { ok: false, error: 'Script exceeds the ' + PINE_MAX_SOURCE_LENGTH.toLocaleString() + ' character limit.' };
  const version = source.match(/^\s*\/\/\s*@version\s*=\s*([56])\s*$/m);
  if (!version) return { ok: false, error: 'Add a supported version directive: //@version=5 or //@version=6.' };
  const executable = source.replace(/^\s*\/\/.*$/gm, '');
  const codeOnly = executable.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
  if (BLOCKED_RUNTIME_IDENTIFIERS.test(codeOnly)) {
    return { ok: false, error: 'This runtime blocks browser, network, storage, dynamic-code and prototype-access APIs. Use Pine language features only.' };
  }
  if (/^\s*import\s+/m.test(executable)) return { ok: false, error: 'External Pine libraries are disabled in this first runtime stage.' };
  if (/\brequest\s*\./i.test(executable)) {
    return { ok: false, error: 'The request.* namespace is disabled in this first runtime stage; runs use only the active chart symbol and timeframe.' };
  }
  if (/\bstrategy\s*\(/i.test(executable)) return { ok: false, error: 'Strategy execution is disabled. Pine Lab currently accepts indicator() scripts only.' };
  if (!/\bindicator\s*\(/i.test(executable)) return { ok: false, error: 'This stage requires an indicator() declaration.' };
  return { ok: true, version: Number(version[1]) as PineVersion };
}

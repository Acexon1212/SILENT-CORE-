const CRYPTO_SYMBOLS = new Set(['BTCUSD','ETHUSD','SOLUSD','BTCUSDT','ETHUSDT','SOLUSDT']);
const CURRENCIES = new Set(['USD','EUR','GBP','JPY','CHF','CAD','AUD','NZD','SEK','NOK','DKK','SGD','HKD','MXN','ZAR','TRY','PLN','CNH']);

export function isForexSymbol(symbol) {
  const value = String(symbol ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  return value.length === 6 && !CRYPTO_SYMBOLS.has(value) &&
    CURRENCIES.has(value.slice(0, 3)) && CURRENCIES.has(value.slice(3));
}

export function isCryptoSymbol(symbol) {
  const value = String(symbol ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  return CRYPTO_SYMBOLS.has(value) || /^(BTC|ETH|SOL|XRP|ADA|DOGE|BNB)(USD|USDT|USDC)$/.test(value);
}

/** FX weekend closure fallback follows New York 17:00, including daylight-saving shifts. */
export function isForexWeekendClosed(timestampMs) {
  const date = new Date(timestampMs);
  const day = date.getUTCDay();
  const hour = date.getUTCHours();
  let closeHourUtc = 22;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const offsetLabel = parts.find((part) => part.type === 'timeZoneName')?.value ?? '';
    const match = offsetLabel.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (match) {
      const offset = (match[1] === '-' ? -1 : 1) *
        (Number(match[2]) + Number(match[3] ?? 0) / 60);
      closeHourUtc = 17 - offset;
    }
  } catch { /* Keep the conservative 22:00 UTC winter fallback. */ }
  const openHourUtc = closeHourUtc;
  return day === 6 || (day === 5 && hour >= closeHourUtc) || (day === 0 && hour < openHourUtc);
}

export function marketSession(symbol, providerState = 'unknown', timestampMs = Date.now()) {
  const state = String(providerState ?? 'unknown').toLowerCase();
  if (state === 'open' || state === 'trading') return 'OPEN';
  if (state === 'closed' || state === 'halted') return 'CLOSED';
  if (isCryptoSymbol(symbol)) return 'OPEN';
  if (isForexSymbol(symbol) && isForexWeekendClosed(timestampMs)) return 'CLOSED';
  return 'UNKNOWN';
}

export function quoteFreshness(quote, nowMs = Date.now(), thresholdSeconds = 60) {
  const timestampMs = Date.parse(quote?.timestamp);
  const timestampAge = Number.isFinite(timestampMs)
    ? Math.max(0, Math.floor((nowMs - timestampMs) / 1000))
    : Infinity;
  // Provider age is a snapshot at receipt; advance it using the provider timestamp
  // so a quiet/closed market never leaves the displayed quote age frozen.
  const age = Number.isFinite(quote?.quoteAgeSeconds)
    ? Math.max(0, quote.quoteAgeSeconds, Number.isFinite(timestampAge) ? timestampAge : 0)
    : timestampAge;
  const session = marketSession(quote?.symbol, quote?.marketState, nowMs);
  if (session === 'CLOSED') return { state: 'CLOSED', stale: false, ageSeconds: age };
  const threshold = isCryptoSymbol(quote?.symbol) ? thresholdSeconds : Math.max(thresholdSeconds, 90);
  return { state: session, stale: quote?.stale === true || age > threshold, ageSeconds: age };
}

export function isExpectedForexClosure(symbol, timestampSeconds) {
  if (!isForexSymbol(symbol)) return false;
  return isForexWeekendClosed(timestampSeconds * 1000);
}

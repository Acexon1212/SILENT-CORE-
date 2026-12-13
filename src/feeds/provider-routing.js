const KRAKEN_PAIRS = new Set(['BTCUSD', 'ETHUSD', 'SOLUSD']);

function cleanSymbol(symbol) {
  return String(symbol).toUpperCase().replace(/[\/_-]/g, '');
}

export function providerForSymbol(symbol) {
  return KRAKEN_PAIRS.has(cleanSymbol(symbol)) ? 'Kraken' : 'BiQuote';
}

export function providerLabel(symbol) {
  return providerForSymbol(symbol) === 'Kraken' ? 'KRAKEN SPOT' : 'BIQUOTE';
}

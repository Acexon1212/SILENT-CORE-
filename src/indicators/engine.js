const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const mean = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const validBars = (bars) => Array.isArray(bars) ? bars.filter((bar) =>
  bar && finite(bar.time) && finite(bar.open) && finite(bar.high) && finite(bar.low) &&
  finite(bar.close) && bar.high >= Math.max(bar.open, bar.close) &&
  bar.low <= Math.min(bar.open, bar.close) && bar.high >= bar.low
).slice().sort((a, b) => a.time - b.time) : [];

export function sma(values, period) {
  if (!Number.isInteger(period) || period < 1) throw new RangeError('period must be a positive integer');
  return values.map((_, index) => index + 1 < period ? null : mean(values.slice(index + 1 - period, index + 1)));
}
export function ema(values, period) {
  if (!Number.isInteger(period) || period < 1) throw new RangeError('period must be a positive integer');
  const alpha = 2 / (period + 1); let previous = null;
  return values.map((value, index) => {
    if (!finite(value)) return null;
    if (index + 1 < period) return null;
    if (previous === null) previous = mean(values.slice(index + 1 - period, index + 1));
    else previous = value * alpha + previous * (1 - alpha);
    return previous;
  });
}
export function rsi(values, period = 14) {
  if (values.length <= period) return values.map(() => null);
  const result = Array(values.length).fill(null);
  let gains = 0; let losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1]; gains += Math.max(change, 0); losses += Math.max(-change, 0);
  }
  let avgGain = gains / period; let avgLoss = losses / period;
  const value = () => avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);
  result[period] = value();
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
    result[i] = value();
  }
  return result;
}
export function macd(values, fast = 12, slow = 26, signal = 9) {
  if (fast >= slow) throw new RangeError('fast period must be below slow period');
  const fastLine = ema(values, fast); const slowLine = ema(values, slow);
  const line = values.map((_, i) => fastLine[i] === null || slowLine[i] === null ? null : fastLine[i] - slowLine[i]);
  const validStart = line.findIndex((value) => value !== null);
  const compact = validStart < 0 ? [] : line.slice(validStart).filter(finite);
  const signalCompact = ema(compact, signal);
  const signalLine = Array(values.length).fill(null);
  signalCompact.forEach((value, i) => { signalLine[validStart + i] = value; });
  return { line, signal: signalLine, histogram: line.map((value, i) => value === null || signalLine[i] === null ? null : value - signalLine[i]) };
}
export function bollinger(values, period = 20, deviations = 2) {
  const middle = sma(values, period);
  const upper = values.map((_, i) => {
    if (middle[i] === null) return null;
    const window = values.slice(i + 1 - period, i + 1);
    const variance = mean(window.map((value) => (value - middle[i]) ** 2));
    return middle[i] + deviations * Math.sqrt(variance);
  });
  return { middle, upper, lower: middle.map((value, i) => value === null ? null : 2 * value - upper[i]) };
}
export function atr(bars, period = 14) {
  const ranges = bars.map((bar, i) => {
    if (i === 0) return bar.high - bar.low;
    const previous = bars[i - 1].close;
    return Math.max(bar.high - bar.low, Math.abs(bar.high - previous), Math.abs(bar.low - previous));
  });
  return ema(ranges, period);
}
export function vwap(bars) {
  let pv = 0; let volume = 0;
  return bars.map((bar) => {
    if (!finite(bar.volume) || bar.volume < 0) return null;
    const typical = (bar.high + bar.low + bar.close) / 3;
    pv += typical * bar.volume; volume += bar.volume;
    return volume > 0 ? pv / volume : null;
  });
}
export function obv(bars) {
  let total = 0;
  return bars.map((bar, i) => {
    if (i > 0 && finite(bar.volume)) {
      if (bar.close > bars[i - 1].close) total += bar.volume;
      else if (bar.close < bars[i - 1].close) total -= bar.volume;
    }
    return total;
  });
}
export function stochastic(bars, period = 14, smooth = 3) {
  const k = bars.map((bar, i) => {
    if (i + 1 < period) return null;
    const window = bars.slice(i + 1 - period, i + 1);
    const high = Math.max(...window.map((item) => item.high));
    const low = Math.min(...window.map((item) => item.low));
    return high === low ? 50 : ((bar.close - low) / (high - low)) * 100;
  });
  return { k, d: sma(k.map((v) => v ?? Number.NaN), smooth).map((v) => finite(v) ? v : null) };
}
export function cci(bars, period = 20) {
  const typical = bars.map((bar) => (bar.high + bar.low + bar.close) / 3);
  return typical.map((value, i) => {
    if (i + 1 < period) return null;
    const window = typical.slice(i + 1 - period, i + 1);
    const avg = mean(window);
    const deviation = mean(window.map((item) => Math.abs(item - avg)));
    return deviation === 0 ? 0 : (value - avg) / (0.015 * deviation);
  });
}
export function williamsR(bars, period = 14) {
  return bars.map((bar, i) => {
    if (i + 1 < period) return null;
    const window = bars.slice(i + 1 - period, i + 1);
    const high = Math.max(...window.map((item) => item.high));
    const low = Math.min(...window.map((item) => item.low));
    return high === low ? -50 : ((high - bar.close) / (high - low)) * -100;
  });
}
export function mfi(bars, period = 14) {
  const flow = bars.map((bar) => ({ typical: (bar.high + bar.low + bar.close) / 3,
    money: ((bar.high + bar.low + bar.close) / 3) * (finite(bar.volume) ? bar.volume : 0) }));
  return bars.map((_, i) => {
    if (i < period) return null;
    let positive = 0; let negative = 0;
    for (let j = i - period + 1; j <= i; j++) {
      if (flow[j].typical > flow[j - 1].typical) positive += flow[j].money;
      else if (flow[j].typical < flow[j - 1].typical) negative += flow[j].money;
    }
    return negative === 0 ? (positive === 0 ? 50 : 100) : 100 - 100 / (1 + positive / negative);
  });
}
export function donchian(bars, period = 20) {
  return bars.map((_, i) => {
    if (i + 1 < period) return null;
    const window = bars.slice(i + 1 - period, i + 1);
    return { upper: Math.max(...window.map((bar) => bar.high)), lower: Math.min(...window.map((bar) => bar.low)) };
  });
}
export function keltner(bars, period = 20, multiplier = 2) {
  const middle = ema(bars.map((bar) => bar.close), period);
  const range = atr(bars, period);
  return { middle, upper: middle.map((v, i) => v === null || range[i] === null ? null : v + multiplier * range[i]),
    lower: middle.map((v, i) => v === null || range[i] === null ? null : v - multiplier * range[i]) };
}
export function ichimoku(bars, conversion = 9, base = 26, span = 52) {
  const mid = (i, period) => {
    if (i + 1 < period) return null;
    const w = bars.slice(i + 1 - period, i + 1);
    return (Math.max(...w.map((b) => b.high)) + Math.min(...w.map((b) => b.low))) / 2;
  };
  const tenkan = bars.map((_, i) => mid(i, conversion));
  const kijun = bars.map((_, i) => mid(i, base));
  const senkouA = tenkan.map((v, i) => v === null || kijun[i] === null ? null : (v + kijun[i]) / 2);
  const senkouB = bars.map((_, i) => mid(i, span));
  const chikou = bars.map((bar) => bar.close);
  return { tenkan, kijun, senkouA, senkouB, chikou };
}

export function detectPivots(bars, left = 2, right = 2) {
  const highs = []; const lows = [];
  for (let i = left; i < bars.length - right; i++) {
    const high = bars[i].high; const low = bars[i].low;
    const highWindow = bars.slice(i - left, i + right + 1);
    if (highWindow.every((bar, j) => j === left || high > bar.high)) highs.push({ index: i, time: bars[i].time, price: high });
    if (highWindow.every((bar, j) => j === left || low < bar.low)) lows.push({ index: i, time: bars[i].time, price: low });
  }
  return { highs, lows };
}
export function detectStructure(bars, options = {}) {
  const internal = detectPivots(bars, options.internalLeft ?? 2, options.internalRight ?? 2);
  const swing = detectPivots(bars, options.swingLeft ?? 25, options.swingRight ?? 25);
  const events = []; let lastHigh = null; let lastLow = null; let bias = 'neutral';
  const highMap = new Map(internal.highs.map((p) => [p.index + (options.internalRight ?? 2), p]));
  const lowMap = new Map(internal.lows.map((p) => [p.index + (options.internalRight ?? 2), p]));
  for (let i = 0; i < bars.length; i++) {
    if (highMap.has(i)) lastHigh = highMap.get(i);
    if (lowMap.has(i)) lastLow = lowMap.get(i);
    const bar = bars[i];
    if (lastHigh && bar.close > lastHigh.price && (i === 0 || bars[i - 1].close <= lastHigh.price)) {
      const type = bias === 'bearish' ? 'CHoCH' : 'BOS'; events.push({ type, direction: 'bullish', level: lastHigh.price, time: bar.time, confirmed: true }); bias = 'bullish'; lastHigh = null;
    }
    if (lastLow && bar.close < lastLow.price && (i === 0 || bars[i - 1].close >= lastLow.price)) {
      const type = bias === 'bullish' ? 'CHoCH' : 'BOS'; events.push({ type, direction: 'bearish', level: lastLow.price, time: bar.time, confirmed: true }); bias = 'bearish'; lastLow = null;
    }
  }
  return { bias, events, internal, swing, latest: events.at(-1) ?? null };
}
export function detectFairValueGaps(bars, options = {}) {
  const minAtr = options.minAtr ?? 0;
  const ranges = atr(bars, options.atrPeriod ?? 14);
  const gaps = [];
  for (let i = 2; i < bars.length; i++) {
    const first = bars[i - 2]; const third = bars[i];
    const threshold = (ranges[i] ?? 0) * minAtr;
    if (third.low > first.high && third.low - first.high >= threshold) gaps.push({ direction: 'bullish', low: first.high, high: third.low, formedAt: third.time, index: i, mitigated: false });
    if (third.high < first.low && first.low - third.high >= threshold) gaps.push({ direction: 'bearish', low: third.high, high: first.low, formedAt: third.time, index: i, mitigated: false });
  }
  for (const gap of gaps) {
    for (let i = gap.index + 1; i < bars.length; i++) {
      if (gap.direction === 'bullish' ? bars[i].low <= gap.low : bars[i].high >= gap.high) { gap.mitigated = true; gap.mitigatedAt = bars[i].time; break; }
    }
  }
  return gaps;
}
export function detectEqualLevels(pivots, options = {}) {
  const threshold = options.threshold ?? 0.001;
  const lookback = options.lookback ?? 50;
  const find = (items, type) => {
    const results = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      if (items[j].index - items[i].index > lookback) break;
      const distance = Math.abs(items[j].price - items[i].price) / Math.max(Math.abs(items[i].price), 1e-12);
      if (distance <= threshold) results.push({ type, price: (items[i].price + items[j].price) / 2, first: items[i], second: items[j], confirmed: true });
    }
    return results;
  };
  return [...find(pivots.highs, 'EQH'), ...find(pivots.lows, 'EQL')];
}
export function detectOrderBlocks(bars, structure, options = {}) {
  const range = atr(bars, options.atrPeriod ?? 14);
  const blocks = [];
  for (const event of structure.events) {
    const i = bars.findIndex((bar) => bar.time === event.time);
    if (i < 1) continue;
    const displacement = Math.abs(bars[i].close - bars[i].open);
    if (range[i] && displacement < range[i] * (options.displacementAtr ?? 0.8)) continue;
    let origin = i - 1;
    while (origin > Math.max(0, i - (options.searchBack ?? 12))) {
      const candidate = bars[origin];
      if ((event.direction === 'bullish' && candidate.close < candidate.open) ||
          (event.direction === 'bearish' && candidate.close > candidate.open)) break;
      origin--;
    }
    const candle = bars[origin];
    if (!candle || !((event.direction === 'bullish' && candle.close < candle.open) || (event.direction === 'bearish' && candle.close > candle.open))) continue;
    const block = { direction: event.direction, low: candle.low, high: candle.high, formedAt: event.time, sourceTime: candle.time, mitigated: false };
    for (let j = i + 1; j < bars.length; j++) {
      if (event.direction === 'bullish' ? bars[j].low <= block.low : bars[j].high >= block.high) { block.mitigated = true; block.mitigatedAt = bars[j].time; break; }
    }
    blocks.push(block);
  }
  return blocks;
}
export function detectLiquiditySweeps(bars, pivots) {
  const sweeps = [];
  for (const pivot of pivots.highs) for (let i = pivot.index + 1; i < bars.length; i++) {
    if (bars[i].high > pivot.price && bars[i].close < pivot.price) { sweeps.push({ direction: 'bearish', level: pivot.price, time: bars[i].time, confirmed: true }); break; }
  }
  for (const pivot of pivots.lows) for (let i = pivot.index + 1; i < bars.length; i++) {
    if (bars[i].low < pivot.price && bars[i].close > pivot.price) { sweeps.push({ direction: 'bullish', level: pivot.price, time: bars[i].time, confirmed: true }); break; }
  }
  return sweeps.sort((a, b) => a.time - b.time);
}

export function detectInverseFairValueGaps(bars, options = {}) {
  const base = detectFairValueGaps(bars, options);
  const inversions = [];
  for (const gap of base) {
    for (let i = gap.index + 1; i < bars.length; i++) {
      const crossed = gap.direction === 'bullish'
        ? bars[i].close < gap.low
        : bars[i].close > gap.high;
      if (!crossed) continue;
      const inverted = {
        direction: gap.direction === 'bullish' ? 'bearish' : 'bullish',
        low: gap.low, high: gap.high, formedAt: bars[i].time,
        sourceTime: gap.formedAt, index: i, mitigated: false,
      };
      for (let j = i + 1; j < bars.length; j++) {
        if (inverted.direction === 'bullish' ? bars[j].low <= inverted.low : bars[j].high >= inverted.high) {
          inverted.mitigated = true; inverted.mitigatedAt = bars[j].time; break;
        }
      }
      inversions.push(inverted);
      break;
    }
  }
  return inversions;
}
export function detectBalancedPriceRanges(bars, options = {}) {
  const gaps = detectFairValueGaps(bars, options);
  const ranges = [];
  for (let i = 0; i < gaps.length; i++) for (let j = i + 1; j < gaps.length; j++) {
    if (gaps[i].direction === gaps[j].direction) continue;
    const low = Math.max(gaps[i].low, gaps[j].low);
    const high = Math.min(gaps[i].high, gaps[j].high);
    if (low >= high) continue;
    const later = gaps[i].index > gaps[j].index ? gaps[i] : gaps[j];
    ranges.push({ low, high, formedAt: later.formedAt, index: later.index, mitigated: false });
  }
  for (const range of ranges) for (let i = range.index + 1; i < bars.length; i++) {
    if (bars[i].low <= range.high && bars[i].high >= range.low) {
      range.mitigated = true; range.mitigatedAt = bars[i].time; break;
    }
  }
  return ranges;
}
export function detectDisplacement(bars, options = {}) {
  const period = options.atrPeriod ?? 14;
  const multiplier = options.multiplier ?? 1.5;
  const minBodyRatio = options.minBodyRatio ?? 0.65;
  const ranges = atr(bars, period);
  return bars.flatMap((bar, index) => {
    const averageRange = ranges[index];
    if (!averageRange || averageRange <= 0) return [];
    const body = Math.abs(bar.close - bar.open);
    const fullRange = bar.high - bar.low;
    const closeLocation = fullRange > 0 ? (bar.close - bar.low) / fullRange : 0.5;
    if (body < averageRange * multiplier || body / Math.max(fullRange, 1e-12) < minBodyRatio) return [];
    const bullish = bar.close > bar.open && closeLocation >= 0.75;
    const bearish = bar.close < bar.open && closeLocation <= 0.25;
    return bullish || bearish ? [{ direction: bullish ? 'bullish' : 'bearish', index, time: bar.time, high: bar.high, low: bar.low, body, atr: averageRange, confirmed: true }] : [];
  });
}
export function detectOptimalTradeEntry(bars, options = {}) {
  const left = options.left ?? 2; const right = options.right ?? 2;
  const pivots = detectPivots(bars, left, right);
  const high = pivots.highs.at(-1); const low = pivots.lows.at(-1);
  if (!high || !low || high.index === low.index) return null;
  const bullish = low.index < high.index;
  const start = bullish ? low : high;
  const end = bullish ? high : low;
  const range = Math.abs(end.price - start.price);
  if (!range) return null;
  const shallow = bullish ? end.price - range * 0.618 : end.price + range * 0.618;
  const deep = bullish ? end.price - range * 0.79 : end.price + range * 0.79;
  return { direction: bullish ? 'bullish' : 'bearish', swingStart: start, swingEnd: end,
    low: Math.min(shallow, deep), high: Math.max(shallow, deep), fib618: shallow, fib79: deep,
    equilibrium: (start.price + end.price) / 2, confirmed: true };
}
export function detectSessionLevels(bars, options = {}) {
  const sessions = options.sessions ?? [
    { name: 'ASIA', startHour: 0, endHour: 8 },
    { name: 'LONDON', startHour: 7, endHour: 16 },
    { name: 'NEW YORK', startHour: 13, endHour: 22 },
  ];
  const bySession = new Map();
  for (const bar of bars) {
    const date = new Date(bar.time * 1000);
    const day = date.toISOString().slice(0, 10);
    const hour = date.getUTCHours() + date.getUTCMinutes() / 60;
    for (const session of sessions) {
      const active = session.startHour <= session.endHour
        ? hour >= session.startHour && hour < session.endHour
        : hour >= session.startHour || hour < session.endHour;
      if (!active) continue;
      const key = day + ':' + session.name;
      const current = bySession.get(key) ?? { name: session.name, date: day, high: -Infinity, low: Infinity, startTime: bar.time, endTime: bar.time };
      current.high = Math.max(current.high, bar.high); current.low = Math.min(current.low, bar.low); current.endTime = bar.time;
      bySession.set(key, current);
    }
  }
  return [...bySession.values()].sort((a, b) => a.startTime - b.startTime);
}
export function detectPreviousPeriodLevels(bars, period = 'day') {
  const keyFor = (time) => {
    const date = new Date(time * 1000);
    if (period === 'week') {
      const day = (date.getUTCDay() + 6) % 7;
      date.setUTCDate(date.getUTCDate() - day);
    } else if (period === 'month') date.setUTCDate(1);
    else date.setUTCHours(0, 0, 0, 0);
    return date.toISOString().slice(0, 10);
  };
  const buckets = new Map();
  for (const bar of bars) {
    const key = keyFor(bar.time);
    const bucket = buckets.get(key) ?? { key, high: -Infinity, low: Infinity, startTime: bar.time, endTime: bar.time };
    bucket.high = Math.max(bucket.high, bar.high); bucket.low = Math.min(bucket.low, bar.low); bucket.endTime = bar.time;
    buckets.set(key, bucket);
  }
  const ordered = [...buckets.values()].sort((a, b) => a.startTime - b.startTime);
  return ordered.slice(1).map((bucket, index) => ({ period: bucket.key, high: ordered[index].high, low: ordered[index].low,
    previousPeriod: ordered[index].key, startTime: bucket.startTime, confirmed: true }));
}

export function premiumDiscount(bars, lookback = 50) {
  if (!bars.length) return null;
  const window = bars.slice(-lookback);
  const high = Math.max(...window.map((bar) => bar.high));
  const low = Math.min(...window.map((bar) => bar.low));
  const equilibrium = (high + low) / 2;
  const close = bars.at(-1).close;
  return { high, low, equilibrium, close, zone: close > equilibrium ? 'premium' : close < equilibrium ? 'discount' : 'equilibrium' };
}
export function buildAnalysisSnapshot(inputBars, options = {}) {
  const bars = validBars(inputBars);
  if (!bars.length) return { bars: 0, ready: false, reason: 'No valid OHLC bars.' };
  const closes = bars.map((bar) => bar.close);
  const pivots = detectPivots(bars, options.pivotLeft ?? 2, options.pivotRight ?? 2);
  const structure = detectStructure(bars, options.structure);
  const fvg = detectFairValueGaps(bars, options.fvg);
  const equalLevels = detectEqualLevels(pivots, options.equalLevels);
  const blocks = detectOrderBlocks(bars, structure, options.orderBlocks);
  const sweeps = detectLiquiditySweeps(bars, pivots);
  const bb = bollinger(closes, 20, 2);
  const macdResult = macd(closes);
  const rsiValues = rsi(closes, 14);
  const atrValues = atr(bars, 14);
  const ema20 = ema(closes, 20); const ema50 = ema(closes, 50);
  const last = bars.length - 1;
  return {
    bars: bars.length, ready: bars.length >= 52, lastTime: bars[last].time, close: closes[last],
    technical: {
      ema20: ema20[last], ema50: ema50[last], rsi14: rsiValues[last],
      macd: macdResult.line[last], macdSignal: macdResult.signal[last], macdHistogram: macdResult.histogram[last],
      atr14: atrValues[last], bollinger: { upper: bb.upper[last], middle: bb.middle[last], lower: bb.lower[last] },
      vwap: vwap(bars).at(-1), obv: obv(bars).at(-1),
      stochastic: stochastic(bars).k.at(-1), cci: cci(bars).at(-1),
      williamsR: williamsR(bars).at(-1), mfi: mfi(bars).at(-1),
      keltner: { upper: keltner(bars).upper.at(-1), middle: keltner(bars).middle.at(-1), lower: keltner(bars).lower.at(-1) },
      donchian: donchian(bars).at(-1), ichimoku: { tenkan: ichimoku(bars).tenkan.at(-1), kijun: ichimoku(bars).kijun.at(-1) },
    },
    institutional: {
      structure, pivots, equalLevels, fairValueGaps: fvg, orderBlocks: blocks,
      liquiditySweeps: sweeps, premiumDiscount: premiumDiscount(bars, options.rangeLookback ?? 50),
      inverseFairValueGaps: detectInverseFairValueGaps(bars, options.fvg),
      balancedPriceRanges: detectBalancedPriceRanges(bars, options.fvg),
      displacement: detectDisplacement(bars, options.displacement),
      optimalTradeEntry: detectOptimalTradeEntry(bars, options.ote),
      sessions: detectSessionLevels(bars, options.sessions),
      previousDayLevels: detectPreviousPeriodLevels(bars, 'day'),
      previousWeekLevels: detectPreviousPeriodLevels(bars, 'week'),
      previousMonthLevels: detectPreviousPeriodLevels(bars, 'month'),
    },
  };
}

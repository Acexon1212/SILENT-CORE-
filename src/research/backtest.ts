export type ResearchBar = { time: number; open: number; high: number; low: number; close: number; volume?: number };
export type BacktestConfig = {
  fastLength: number;
  slowLength: number;
  initialCapital: number;
  feeBps: number;
  spreadBps: number;
  slippageBps: number;
};
export type BacktestTrade = {
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  pnl: number;
  returnPct: number;
  exitReason: 'EMA CROSS DOWN' | 'SEGMENT END';
};
export type EquityPoint = { time: number; equity: number };
export type DrawdownPoint = { time: number; drawdownPct: number };
export type BacktestMetrics = {
  startIndex: number;
  endIndex: number;
  bars: number;
  trades: number;
  winRate: number | null;
  netReturnPct: number;
  buyHoldReturnPct: number;
  maxDrawdownPct: number;
  profitFactor: number | null;
  finalEquity: number;
  tradesLog: BacktestTrade[];
  equityCurve: EquityPoint[];
  drawdownCurve: DrawdownPoint[];
};
export type ResearchBacktestResult = {
  config: BacktestConfig;
  totalBars: number;
  splits: { development: BacktestMetrics; validation: BacktestMetrics; test: BacktestMetrics };
  walkForward: BacktestMetrics[];
  assumptions: string[];
};

function ema(values: number[], length: number): number[] {
  const alpha = 2 / (length + 1);
  const result = new Array<number>(values.length);
  result[0] = values[0];
  for (let i = 1; i < values.length; i += 1) result[i] = alpha * values[i] + (1 - alpha) * result[i - 1];
  return result;
}

function metricsForRange(
  bars: ResearchBar[], fast: number[], slow: number[], start: number, end: number, config: BacktestConfig,
): BacktestMetrics {
  const fee = config.feeBps / 10_000;
  const halfSpread = config.spreadBps / 20_000;
  const slippage = config.slippageBps / 10_000;
  const buyCost = 1 + halfSpread + slippage;
  const sellCost = 1 - halfSpread - slippage;
  let cash = config.initialCapital;
  let quantity = 0;
  let entryEquity = 0;
  let wins = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let trades = 0;
  const tradesLog: BacktestTrade[] = [];
  const equityCurve: EquityPoint[] = [{ time: bars[start].time, equity: config.initialCapital }];
  let entryTime = 0;
  let entryPrice = 0;
  let peak = config.initialCapital;
  let maxDrawdown = 0;

  const equityAt = (price: number) => quantity > 0 ? quantity * price * sellCost * (1 - fee) : cash;
  for (let i = start; i < end - 1; i += 1) {
    const warmedUp = i > 0 && i >= config.slowLength * 3;
    const crossUp = warmedUp && fast[i - 1] <= slow[i - 1] && fast[i] > slow[i];
    const crossDown = warmedUp && fast[i - 1] >= slow[i - 1] && fast[i] < slow[i];
    const nextOpen = bars[i + 1].open;
    if (quantity === 0 && crossUp) {
      const fill = nextOpen * buyCost;
      quantity = cash * (1 - fee) / fill;
      entryEquity = cash;
      entryTime = bars[i + 1].time;
      entryPrice = fill;
      cash = 0;
    } else if (quantity > 0 && crossDown) {
      const exit = quantity * nextOpen * sellCost * (1 - fee);
      const pnl = exit - entryEquity;
      trades += 1;
      if (pnl > 0) { wins += 1; grossProfit += pnl; } else grossLoss += Math.abs(pnl);
      tradesLog.push({ entryTime, exitTime: bars[i + 1].time, entryPrice, exitPrice: nextOpen * sellCost, pnl, returnPct: pnl / entryEquity * 100, exitReason: 'EMA CROSS DOWN' });
      cash = exit;
      quantity = 0;
      entryEquity = 0;
      entryTime = 0;
      entryPrice = 0;
    }
    const equity = equityAt(bars[i + 1].close);
    equityCurve.push({ time: bars[i + 1].time, equity });
    peak = Math.max(peak, equity);
    if (peak > 0) maxDrawdown = Math.max(maxDrawdown, (peak - equity) / peak);
  }

  if (quantity > 0) {
    const exit = quantity * bars[end - 1].close * sellCost * (1 - fee);
    const pnl = exit - entryEquity;
    trades += 1;
    if (pnl > 0) { wins += 1; grossProfit += pnl; } else grossLoss += Math.abs(pnl);
    tradesLog.push({ entryTime, exitTime: bars[end - 1].time, entryPrice, exitPrice: bars[end - 1].close * sellCost, pnl, returnPct: pnl / entryEquity * 100, exitReason: 'SEGMENT END' });
    cash = exit;
    peak = Math.max(peak, cash);
    if (peak > 0) maxDrawdown = Math.max(maxDrawdown, (peak - cash) / peak);
  }
  const finalEquity = cash;
  if (equityCurve.length && equityCurve[equityCurve.length - 1].time === bars[end - 1].time) equityCurve[equityCurve.length - 1] = { time: bars[end - 1].time, equity: finalEquity };
  else equityCurve.push({ time: bars[end - 1].time, equity: finalEquity });
  let curvePeak = config.initialCapital;
  const drawdownCurve = equityCurve.map((point) => {
    curvePeak = Math.max(curvePeak, point.equity);
    return { time: point.time, drawdownPct: curvePeak > 0 ? (curvePeak - point.equity) / curvePeak * 100 : 0 };
  });
  const curveMaxDrawdown = Math.max(0, ...drawdownCurve.map((point) => point.drawdownPct));
  const firstFill = bars[Math.min(start + 1, end - 1)].open * buyCost;
  const buyHoldQty = config.initialCapital * (1 - fee) / firstFill;
  const buyHoldFinal = buyHoldQty * bars[end - 1].close * sellCost * (1 - fee);
  const netReturnPct = (finalEquity / config.initialCapital - 1) * 100;
  const buyHoldReturnPct = (buyHoldFinal / config.initialCapital - 1) * 100;
  return {
    startIndex: start, endIndex: end, bars: end - start, trades,
    winRate: trades ? wins / trades * 100 : null,
    netReturnPct, buyHoldReturnPct, maxDrawdownPct: Math.max(maxDrawdown * 100, curveMaxDrawdown),
    profitFactor: trades === 0 ? null : grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? null : 0,
    finalEquity, tradesLog, equityCurve, drawdownCurve,
  };
}

export function runEmaCrossoverResearch(barsInput: readonly ResearchBar[], configInput: BacktestConfig): ResearchBacktestResult {
  const config = { ...configInput };
  if (!Number.isInteger(config.fastLength) || !Number.isInteger(config.slowLength) ||
      config.fastLength < 2 || config.slowLength <= config.fastLength || config.slowLength > 200) {
    throw new Error('EMA lengths must be integers: fast 2–199 and slow greater than fast, up to 200.');
  }
  if (![config.initialCapital, config.feeBps, config.spreadBps, config.slippageBps].every(Number.isFinite) ||
      config.initialCapital <= 0 || [config.feeBps, config.spreadBps, config.slippageBps].some((v) => v < 0 || v > 500)) {
    throw new Error('Capital must be positive and cost assumptions must be between 0 and 500 basis points.');
  }
  const bars = [...barsInput].filter((bar) =>
    Number.isFinite(bar.time) && [bar.open, bar.high, bar.low, bar.close].every(Number.isFinite) &&
    bar.high >= Math.max(bar.open, bar.close) && bar.low <= Math.min(bar.open, bar.close) && bar.high >= bar.low)
    .sort((a, b) => a.time - b.time);
  if (bars.length < Math.max(120, config.slowLength + 20)) {
    throw new Error(`At least ${Math.max(120, config.slowLength + 20)} valid candles are required for chronological and rolling evaluation.`);
  }
  const closes = bars.map((bar) => bar.close);
  const fast = ema(closes, config.fastLength);
  const slow = ema(closes, config.slowLength);
  const developmentEnd = Math.floor(bars.length * 0.6);
  const validationEnd = Math.floor(bars.length * 0.8);
  const walkForwardStart = Math.floor(bars.length * 0.5);
  const walkForwardFoldSize = Math.floor((bars.length - walkForwardStart) / 3);
  if (developmentEnd < 20 || validationEnd - developmentEnd < 20 || bars.length - validationEnd < 20 || walkForwardFoldSize < 20) {
    throw new Error('Not enough candles in each chronological evaluation segment.');
  }
  return {
    config,
    totalBars: bars.length,
    splits: {
      development: metricsForRange(bars, fast, slow, 0, developmentEnd, config),
      validation: metricsForRange(bars, fast, slow, developmentEnd, validationEnd, config),
      test: metricsForRange(bars, fast, slow, validationEnd, bars.length, config),
    },
    walkForward: [
      metricsForRange(bars, fast, slow, walkForwardStart, walkForwardStart + walkForwardFoldSize, config),
      metricsForRange(bars, fast, slow, walkForwardStart + walkForwardFoldSize, walkForwardStart + walkForwardFoldSize * 2, config),
      metricsForRange(bars, fast, slow, walkForwardStart + walkForwardFoldSize * 2, bars.length, config),
    ],
    assumptions: [
      'Long-only, unleveraged spot-style simulation; no order is sent.',
      'Signals are evaluated at candle close and filled at the next candle open.',
      'EMA values are causal; no future candles are used to form a signal.',
      'Fee, half-spread and slippage are fixed user assumptions on each side.',
      'Any open position is force-closed at the segment end close.',
      'Development, validation and final test are chronological 60% / 20% / 20% segments; no parameter optimization is performed.',
      'Rolling report uses three sequential out-of-sample slices after a 50% initial history window. The EMA rule and parameters remain fixed; this is not model retraining or parameter optimization.',
      'No funding, borrow costs, market impact, partial fills, exchange outages or taxes are modeled.',
    ],
  };
}

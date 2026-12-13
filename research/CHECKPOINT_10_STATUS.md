# Checkpoint 10 — Research Lab Foundation

## Implemented
- Replaced the Research Lab placeholder with a provider-backed, local EMA-crossover research backtest.
- Fetches up to 500 candles from the active chart's configured provider and timeframe. It requires valid real provider history; it does not generate market data.
- Uses chronological development / validation / test splits (60% / 20% / 20%).
- Computes EMA signals causally from prior/current closes and enters/exits at the next candle open.
- Uses long-only, unleveraged, spot-style simulation with configurable starting quote units, fee basis points per side, round-trip spread basis points and slippage basis points per side.
- Reports net return, buy-and-hold comparison, max drawdown, trades, win rate, profit factor and final equity for each segment.
- Provides a final-test equity curve and a trade-by-trade ledger with entry/exit times, adjusted fill prices, net PnL, return and exit reason.
- Warms the slow EMA for three slow-length periods before accepting crossover signals.
- Rejects malformed OHLC candles, invalid parameters, excessive cost assumptions and insufficient history.
- Includes explicit assumptions and exclusions in the UI. No broker execution or notifications exist in this module.

## Research integrity boundaries
- The final 20% is a chronological holdout; it is not used to tune parameters.
- Development and validation results are not evidence of future performance.
- The current engine tests one fixed EMA-crossover rule. It is not a general Pine strategy runtime, optimizer, machine-learning system or walk-forward retraining pipeline.
- Fixed fee/spread/slippage inputs are user assumptions, not measured execution costs.
- The simulation excludes leverage, funding, borrow costs, market impact, partial fills, taxes and provider outages.
- Results are computed locally from the selected provider candles; they are not investment instructions.

## Verification
- The implementation revision was built, typechecked, tested and deployed successfully before the final display refinement.
- TypeScript, unit tests and production build passed on implementation commit `2cf330bc8351dd550f85c25f9d06ff8261492ca0`; subsequent trade-ledger/equity-curve refinements are undergoing their own CI and deployment checks.
- Manual Android validation is outstanding: run the research backtest from the installed PWA, check insufficient-history errors, verify all three split cards and compare a second symbol/timeframe.

## Next stage
- Add trade-by-trade ledger, equity curve and drawdown curve.
- Add a no-parameter-optimization walk-forward report with expanding/rolling windows.
- Add benchmark and data-quality context.
- Keep machine learning and model promotion gated until the deterministic baseline and holdout reporting are stable.

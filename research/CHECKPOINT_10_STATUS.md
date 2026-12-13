# Checkpoint 10 — Research Lab Foundation

## Implemented
- Replaced the Research Lab placeholder with a provider-backed, local EMA-crossover research backtest.
- Requests up to 500 candles from the active chart's configured provider and timeframe. Research now excludes the provider's explicitly flagged still-open candle; it uses closed OHLC history only. It requires valid real provider history and does not generate market data.
- Reports the final test as inconclusive when there are zero test trades, low sample below 10 trades, or trade activity observed at 10 or more trades. These are descriptive UI labels, not statistical significance thresholds.
- Profit factor is undefined (`null` / displayed as `—`) when a segment has no trades, rather than misleadingly reporting zero.
- Uses chronological development / validation / test splits (60% / 20% / 20%).
- Computes EMA signals causally from prior/current closes and enters/exits at the next candle open.
- Uses long-only, unleveraged, spot-style simulation with configurable starting quote units, fee basis points per side, round-trip spread basis points and slippage basis points per side.
- Reports net return, buy-and-hold comparison, max drawdown, trades, win rate, profit factor and final equity for each segment.
- Provides a final-test equity curve, drawdown curve and a trade-by-trade ledger with entry/exit times, adjusted fill prices, net PnL, return and exit reason.
- Adds three sequential rolling out-of-sample windows after an initial 50% history window. The EMA rule and parameters remain fixed across windows; this is not model retraining or parameter optimization.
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
- The BiQuote OHLC reference describes a rolling H1 history window of 168 bars; the reported 169-bar H1 sample is consistent with 168 completed bars plus the current open candle. Research now explicitly excludes `isOpen: true` rows. Provider availability may change; the app reports the actual returned count.
- Final implementation commit `571be06178c966f86845bbb0f1b0543e09b07470` passed TypeScript, unit tests, production build and GitHub Pages deployment. The verified revision includes the final-test trade ledger and equity curve.
- Manual Android validation is outstanding: run the research backtest from the installed PWA, check insufficient-history errors, verify all three split cards and compare a second symbol/timeframe.

## Next stage
- Add benchmark and data-quality context.
- Keep machine learning and model promotion gated until the deterministic baseline and holdout reporting are stable.

# Checkpoint 7 — Unified multi-timeframe analysis and confluence

## Implemented in the initial Checkpoint 7 pass
- Added a deterministic, testable confluence engine in `src/analysis/confluence.js`.
- Fetches independent provider OHLC histories for 4H, 1H, 15M and 5M for the selected instrument.
- Calculates per-timeframe evidence from EMA20/EMA50 trend, RSI14 + MACD histogram agreement, confirmed structure bias, recent confirmed liquidity sweeps, and recent displacement / active unmitigated price zones.
- Applies higher-timeframe weighting (4H=3, 1H=3, 15M=2, 5M=1) and shows bullish/bearish evidence agreement separately.
- Qualification requires all four histories, both higher timeframes to agree, both lower timeframes to confirm, no detected conflicts, and at least 65% directional evidence agreement.
- A neutral 15M or 5M, mixed evidence, incomplete history, or higher-timeframe disagreement remains WAIT.
- Uses timeframe-specific event recency windows; checks conflicts between recent displacement and active opposing imbalance zones.
- Added responsive confluence readout in the Market Terminal. Refreshes every 15 seconds and is independent of the chart's selected interval.
- The panel labels the output as evidence agreement, not win probability. It does not place trades.

## Verification
- Unit tests added for missing timeframe data, aligned bullish confluence, lower-timeframe disagreement, neutral evidence, and missing lower-timeframe confirmation.
- GitHub Actions verification and Pages deployment for the latest commit are pending. Do not mark this checkpoint complete until the latest exact commit passes TypeScript, tests, production build and deployment.
- Manual Android validation is pending: confirm all four timeframe rows populate for a supported symbol, switch instruments, rotate the device, and confirm WAIT behavior when a timeframe cannot load.

## Interpretation boundaries
- The weighted score is a deterministic evidence-agreement index, not a statistically calibrated probability or expected return.
- EMA, RSI and MACD are correlated price-derived features; the weights are transparent heuristics, not an edge validated by out-of-sample trading results.
- Liquidity sweeps, order blocks, FVGs and displacement are algorithmic price-action definitions. They do not prove institutional intent, resting orders, or stop-loss placement.
- Provider history may be delayed, incomplete or limited. All four timeframe histories must load before qualification.
- This is decision support for human review, not an autonomous trading system or execution interface.

## Exit criteria
- Exact latest commit passes CI and Pages deployment.
- Automated tests prove incomplete/conflicting evidence remains WAIT.
- User confirms the live deployed panel works on Android and all four timeframe histories populate correctly.
- Then proceed to checkpoint 8 — market scanner.

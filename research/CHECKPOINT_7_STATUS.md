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


## Preset-specific live validation and pivot signal extension

- The original fixed 4H/1H/15M/5M requirement is superseded by three selectable presets:
  - Classic: 1H context → 15M structure → 5M execution.
  - Fast: 1H or 15M context → 5M or 1M execution.
  - Slower: 1D or 4H context → 30M or 15M setup.
- Each preset requests only its selected frames. Per-frame provider failures are isolated and surfaced; stale, missing, timed-out or poor-quality frames force WAIT.
- Regression tests cover missing/stale history for each preset.
- The five-position meter is now gated by the pivot reaction engine's qualified SIGNAL state, rather than MTF alignment alone.
- Daily/weekly pivot map, pivot arrival, bounce, breakout/retest, optional momentum/volume checks, and complete Entry/TP1/TP2/SL plan are implemented in the live analysis flow.
- A complete plan is required before a SIGNAL is emitted. If two forward pivot targets are unavailable or TP1 reward/risk is below 1:1, the engine remains WAIT.
- The pivot calculation currently uses UTC calendar days and Monday-start UTC weeks. Session-specific FX rollover/exchange calendars are not yet integrated.
- Volume is currently excluded from signal qualification because the provider-reported volume semantics have not been independently validated.

## Updated acceptance criteria

- Exact latest commit passes typecheck, all tests and production build.
- Android live session confirms fresh history for every selected timeframe in all three presets.
- Exercise one missing-history and one stale-feed scenario on-device; each must show a named WAIT reason and keep the meter from directional promotion.
- A valid closed-candle bounce and breakout/retest fixture must both be capable of emitting complete plan objects.
- Real provider signal occurrence is not required to pass deterministic unit tests, but live candle availability must be observed and reported honestly.

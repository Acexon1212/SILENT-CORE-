# SILENT CORE Research Lab — Open-Source Review and Architecture

Review date: 2026-12-13

## Decision

Add a separate **Research Lab** workspace. It is not a trading bot and does not execute orders. Its purpose is to collect market intelligence, develop hypotheses, test strategies and evaluate adaptive models before any result is allowed to influence the main analysis engine.

The Research Lab is separate from Pine Lab:
- Pine Lab runs user-authored Pine-compatible indicators/strategies against SILENT CORE chart data.
- Research Lab manages datasets, experiments, backtests, machine-learning training, model versions, drift monitoring and shadow/paper validation.
- A later analysis/confluence engine may consume only approved, versioned outputs from either lab.

## GitHub projects reviewed

### Freqtrade / FreqAI
Repository: https://github.com/freqtrade/freqtrade
Docs: https://www.freqtrade.io/en/stable/freqai/

- Freqtrade is a crypto trading framework with backtesting and dry-run modes.
- FreqAI provides supervised-learning feature engineering, periodic model retraining, model prediction and historical backtesting that simulates periodic retraining.
- Its docs describe background retraining and configurable retraining frequency.
- Best reusable reference for an adaptive supervised ML workflow, not a drop-in browser library.
- Freqtrade is GPL-3.0. FreqAI inherits the project licensing. Do not copy code into the SILENT CORE frontend without a licence review. Prefer isolated service or documented design reference until architecture/licence is approved.

### AI4Finance Foundation / FinRL
Repository: https://github.com/AI4Finance-Foundation/FinRL

- Research framework for financial reinforcement learning, with environments, agents and portfolio/trading tasks.
- Useful for offline experiments and comparisons of RL algorithms.
- Not suitable to run inside the lightweight Android browser app. Training belongs in a separate optional worker/server or user-run research environment.
- Treat all performance as experimental. Reinforcement learning is highly sensitive to reward design, market simulation, costs and data leakage.
- Verify current repository licence and dependency licences before reusing source.

### Hummingbot
Repository: https://github.com/hummingbot/hummingbot

- Apache-2.0 open-source framework with modular exchange and market-making connectors.
- Useful reference for exchange connectivity and execution architecture.
- Not a core Research Lab dependency: SILENT CORE is read-only and does not need market-making execution.
- Do not integrate execution or order-routing components into the current app.

### CCXT
Repository: https://github.com/ccxt/ccxt

- MIT-licensed exchange API library supporting many exchanges.
- It is a connector library, not a market-data source, free hosting service or historical-data archive.
- Useful future option for exchange-native OHLCV and metadata if browser CORS, rate limits and exchange terms are handled through an appropriate adapter.

### ErcinDedeoglu / crypto-market-data
Repository: https://github.com/ErcinDedeoglu/crypto-market-data

- Provides on-chain and derivatives-oriented crypto datasets for research.
- Dataset licence is CC BY 4.0 and requires visible attribution in applications; source README also warns service continuity is not guaranteed.
- Treat it as an optional research input, not a critical live market feed. Validate dataset freshness, schema and availability before using it in experiments.

### Abel-desu / crypto-market
Repository: https://github.com/Abel-desu/crypto-market

- A UI example for a crypto market tracker.
- A tracker UI does not itself establish market-data quality, provider rights or historical completeness.
- Review its current source and licence before reuse. No code is copied into SILENT CORE at this stage.

## Proposed Research Lab architecture

1. **Data catalogue:** provider, instrument, venue, timestamp convention, interval, data fields, licence, attribution, freshness, missing-data status and provenance.
2. **Dataset builder:** candles and (where legitimately available) funding, open interest, liquidations, order-book snapshots, trades and on-chain metrics. Keep source datasets separated and versioned.
3. **Feature pipeline:** technical indicators, volatility/regime descriptors, market structure events and optional derivatives/on-chain features. All features must be computed without future information.
4. **Experiment registry:** hypothesis, strategy/model version, dataset version, parameters, training window, validation window, costs, random seed and code revision.
5. **Backtest/replay:** chronological execution, no look-ahead, no survivorship leakage, realistic spread/fees/slippage, conservative fill assumptions and explicit market-session rules.
6. **Walk-forward/OOS evaluation:** fit only on past data; tune on validation data; preserve untouched test windows; roll forward through multiple regimes. Report sample size and uncertainty.
7. **Adaptive model training:** scheduled retraining on a separate worker, not on the Android UI thread. Keep each model immutable and versioned. Compare new model to champion and simple baselines.
8. **Drift and degradation monitoring:** feature drift, prediction calibration, hit rate, expected value after costs, drawdown, coverage and data quality.
9. **Shadow/paper mode:** record predictions and hypothetical fills without routing orders. Compare predicted and realised outcomes.
10. **Promotion gate:** manual approval only. A model cannot replace the current analysis engine merely because training metrics improve.

## Minimum promotion criteria

- Data provenance and licence are known.
- No future leakage; chronological splits are enforced.
- Results include realistic spread, commission, slippage and funding where relevant.
- Multiple walk-forward windows and an untouched out-of-sample period are reported.
- Results are compared with a naive baseline and existing strategy versions.
- Enough trades/events exist to make the statistics meaningful; confidence intervals and uncertainty are reported.
- Drawdown and tail-risk limits are respected.
- Shadow/paper period is completed with no unexplained divergence.
- Model version, features, parameters, code and data snapshot are reproducible.
- Human approval is required for promotion.

## Device and cost strategy

The Android PWA should be a dashboard and experiment-control surface, not the ML training host. Heavy training should be optional and run locally on a capable computer or on an explicitly configured external worker. Free hosted compute is not guaranteed and may sleep, throttle or impose quotas. Do not claim unlimited free training.

## Current implementation status

- Research Lab navigation and a clearly labelled design-stage workspace have been added.
- The workspace describes the four work areas: Market Intelligence, Backtest & Replay, Adaptive Models, and Shadow/Paper Validation.
- The current workspace is a UI scaffold. Dataset ingestion, backtest engine, model training, experiment persistence and paper simulator are not yet implemented.
- No strategy or ML model has been promoted and no order execution exists.
- The next implementation slice is a reproducible offline experiment format and baseline backtest engine, followed by parser/adapter tests for market data.

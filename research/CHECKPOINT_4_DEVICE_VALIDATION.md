# Checkpoint 4 — Live provider and Android validation

This checklist is intentionally manual. CI uses mocked transports and cannot prove live service availability or the behaviour of a real Android mobile network.

## Prerequisites

- The production app is hosted on an HTTPS origin.
- Open the hosted app in Chrome on the Android device.
- Record device model, Android version, Chrome version, test date/time (UTC), network type and selected provider.

## Test sequence

1. Open the app on Wi-Fi. Confirm the device network diagnostic reads ONLINE and the selected provider status settles to CONNECTED or reports a clear error.
2. Select EURUSD on 5m during an FX trading session. Confirm BiQuote is shown as the source, historical candles load, and the quality panel reports the correct symbol/timeframe.
3. Select a crypto instrument listed by BiQuote on 1m. Confirm BiQuote is shown as the source and quote/candle timestamps advance without duplicated or out-of-order candles.
4. Enable Airplane mode for at least 20 seconds. Confirm the device diagnostic changes to OFFLINE, the feed stops claiming to be live, and quote age continues increasing.
5. Disable Airplane mode. Confirm the device returns ONLINE, provider status reconnects, subscriptions are restored, and historical resynchronisation fills available missed candles. No candle should be fabricated if the provider history is incomplete.
6. Repeat the interruption by switching from Wi-Fi to mobile data and back. Record reconnect time and any remaining gaps.
7. During an FX weekend closure, confirm EURUSD is shown as CLOSED (not falsely labelled as a broken live feed). Confirm a supported crypto instrument remains eligible for continuous trading status when the provider reports it open.
8. Check the local cache diagnostic. If browser storage is unavailable or quota is exhausted, the app should report DEGRADED and continue to distinguish live data from cached history.
9. Reload the installed PWA and repeat a short connectivity test. Confirm the service worker/offline shell does not display cached market prices as live.

## Record results

For each step, record PASS/FAIL, observed provider, symbol/timeframe, quote age, quality report, cache status and any console/network error. Attach screenshots or logs for failures.

## Safety

This is a market-data reliability test only. SILENT CORE remains read-only; do not add order execution or treat a successful feed test as a trading signal.

## Current state

Not yet executed. It requires the hosted HTTPS app and a real Android device/network session.

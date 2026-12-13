# Checkpoint 12 — Production, Android & Security Validation

## Current phase
Production-readiness audit and automated safeguards are in progress. This checkpoint is not complete until automated checks and physical Android/provider validation are recorded.

## Audit findings and changes
- **Live quote integrity:** found that a missing provider tick timestamp was previously replaced with the local receive time. That could make an undated quote appear freshly updated. mapTick now rejects missing/invalid timestamps, non-positive prices, crossed bid/ask, mid outside the bid/ask spread, and timestamps more than 60 seconds in the future. It accepts ISO timestamps and numeric Unix seconds/milliseconds. Provider quote age is used only when finite and non-negative; otherwise age is derived from the provider timestamp.
- **Quote regression tests:** added tests/quote-validation.test.mjs for valid ISO/numeric timestamps, missing/invalid/future timestamps, invalid prices, crossed quotes, inconsistent mid and negative provider ages.
- **Pine Lab hardening:** source policy now rejects known browser, network, storage, dynamic-code and prototype-access identifiers after removing comments and quoted strings. Tests cover blocked identifiers and ensure ordinary labels/comments are not false positives.
- **Pine security boundary:** PineTS executes in a dedicated worker with bounded source/history and a host timeout, but a Web Worker is not a hardened security sandbox. Static source filtering is defence-in-depth only. Users should run trusted scripts; no claim of complete malicious-code isolation is made.
- **CI dependency audit:** added npm audit --omit=dev --audit-level=high to the verification workflow. The resulting audit must be reviewed; a passing build alone is not a security assessment.
- **Documentation:** README updated to describe the actual Pine runtime, limitations, AGPL-3.0-only licence, quote-integrity rules and outstanding device checks.

## Automated exit criteria
- **PASS — production dependency audit:** `npm audit --omit=dev --audit-level=high` passed; no high/critical production dependency advisories blocked the build. This does not assert that there are no low/moderate advisories.
- **PASS — TypeScript:** `npm run typecheck` passed.
- **PASS — unit tests:** `npm run test` passed, including quote validation and Pine policy regression tests.
- **PASS — production build:** `npm run build` passed.
- **PASS — GitHub Pages:** deployment completed successfully for code revision `55eb576d47b5b480240307bbc145ec5f883e55cb` (workflow run `49119551293`).
- No secrets or credentials are committed; public repository settings and GitHub security features are reviewed by the owner.

## Physical Android exit criteria
Use the installed PWA on the actual Android handset and record results, not assumptions:
1. Install/open in standalone mode; reload and confirm app shell/version updates.
2. Verify chart and navigation in portrait and landscape; test touch gestures, drawing controls, indicator panes and chart resizing.
3. Test BiQuote REST and SignalR on both Wi-Fi and Nigerian mobile data. Confirm timestamps advance from provider time, quote age behaves correctly, and no local receive-time substitution occurs.
4. Test EURUSD, GBPUSD, USDJPY, XAUUSD and at least two catalogue-listed crypto instruments. Record actual quote/history availability; catalogue presence is not proof of usable candles.
5. Interrupt connectivity and restore it. Confirm RECONNECTING/ERROR states are visible, candle resync occurs, and cached history is never represented as a live quote.
6. Confirm missing/insufficient history yields WAIT or a clear error, not fabricated prices/candles/signals.
7. Open Live Analysis and verify all 4H/1H/15M/5M states; test symbol switching and an unavailable timeframe.
8. Run Pine Lab with a trusted simple EMA indicator; test a rejected strategy/request script and confirm worker timeout/stop handling.
9. Run Research Lab on a second symbol/timeframe; confirm closed-candle count, test-sample warnings and symbol/timeframe matching in Live Analysis.
10. Reload while offline; confirm cached app shell remains available and live data is clearly unavailable.
11. Inspect browser console for unhandled exceptions and verify no unexpected external requests or broker/order endpoints.

## Not yet verified
- No physical Android test was performed by CI.
- No independent live BiQuote reachability/CORS/WebSocket test from the user's handset or mobile carrier is claimed.
- No full penetration test or hardened Pine sandbox is claimed.
- **Still pending:** physical Android/provider validation, full penetration testing, owner review of repository security settings, and independent live network verification.

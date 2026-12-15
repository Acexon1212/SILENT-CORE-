# Supabase private candle archive and Realtime acceptance

## Database state observed

- `public.market_candles` exists with RLS enabled.
- Owner-scoped SELECT and INSERT policies are present in the migration.
- Recent Supabase edge logs show authenticated REST inserts into `market_candles` returning HTTP 201.
- A recent archive audit found 599 candle rows total. In the audited 24-hour window, EURUSD had 302 1M rows and 285 5M rows; all 587 had `PROVIDER_ISOPEN_FALSE` close evidence and `PROVIDER_REPORTED` volume fields.
- These rows prove provider-reported volume was present, not that its semantic meaning (base units, quote units, or tick count) has been independently verified.
- Recent logs show Realtime websocket handshakes returning HTTP 101. A 101 handshake does not prove an authenticated private Broadcast was received by a subscriber.

## New acceptance instrumentation

- The browser bridge now creates two authenticated private channels on the user's topic: a sender and a separate observer.
- The sender persists candles and emits `candles_archived`.
- The observer subscribes to that same private topic and records a receipt only when the broadcast payload is actually delivered.
- The Account panel reports the receipt timestamp, symbol, timeframe and count. A successful REST insert or websocket handshake alone does not mark the broadcast received.
- Sender and observer subscription failures keep the archive in ARCHIVE_ONLY; REST persistence can continue.
- Reconnection state is tracked for both channels.

## Still required for full acceptance

1. Deploy the latest build.
2. Open the app with the real authenticated account and wait for both private channels to subscribe.
3. Allow a fresh provider-confirmed candle to be archived.
4. Confirm the Account panel displays a received private Realtime broadcast, not merely CONNECTED.
5. Confirm a second device/session for the same user can independently receive the private broadcast and that another user cannot subscribe to the topic or read the row.
6. Exercise reconnect/token refresh and confirm the observer resumes receiving messages after recovery.

Do not mark full private Realtime acceptance complete until these live delivery checks pass. Existing HTTP 201 inserts and HTTP 101 websocket handshakes are partial evidence only.

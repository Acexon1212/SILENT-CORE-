# Supabase private candle archive setup

SILENT CORE uses the existing Supabase project for an authenticated, per-user archive of provider-confirmed closed candles. The browser uses the project's publishable key and the signed-in user's JWT. No service-role key is placed in the frontend.

## Supabase Auth settings

In the Supabase Dashboard, open **Authentication → URL Configuration** and set:

- Site URL: `https://acexon1212.github.io/SILENT-CORE-/`
- Additional redirect URL: `https://acexon1212.github.io/SILENT-CORE/**`
- Local development redirect: `http://localhost:5173/**`

Email/password sign-up uses PKCE and redirects to the app base URL. If email confirmation is enabled, the user must confirm the message before signing in.

## Realtime privacy

In **Project Settings → Realtime**, disable **Allow public access**. The client joins only a private topic:

`user:<authenticated-user-uuid>:market-candles`

The `realtime.messages` SELECT and INSERT policies permit authenticated users only on the topic containing their own `auth.uid()`. Do not make this topic public.

## Database access

The `market_candles` table has RLS enabled. Anonymous access is revoked. Authenticated users have only SELECT and INSERT table privileges, and row policies require `owner_id = auth.uid()`. No UPDATE or DELETE policy is provided. Duplicate writes use the unique `(owner_id, idempotency_key)` constraint and ignore duplicates.

The archive stores provider volume and tick count separately. Missing volume remains NULL. A row is accepted only with explicit BiQuote `isOpen === false` close evidence. Provider and feed labels are provenance supplied by the client, not cryptographic proof of origin.

## What is not enabled

- No broker execution or order placement.
- No service-role key in the browser.
- No shared public candle feed; every account sees only its own archive.
- No claim that archived candles are a complete exchange history.
- Realtime broadcasts carry a compact series/update notice; consumers should read authoritative rows from the database.

## Security follow-up

The current project security scan reports **Leaked Password Protection Disabled**. Enable this under **Authentication → Security and Protection** before opening account registration to a wider audience.

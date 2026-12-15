create table public.market_candles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  provider text not null,
  feed text not null,
  symbol text not null check (symbol = upper(symbol)),
  timeframe text not null check (timeframe in ('1m','5m','15m','30m','1h','4h','1d')),
  opened_at timestamptz not null,
  closed_at timestamptz not null,
  observed_at timestamptz not null,
  open numeric(30,12) not null check (open > 0),
  high numeric(30,12) not null check (high > 0),
  low numeric(30,12) not null check (low > 0),
  close numeric(30,12) not null check (close > 0),
  volume numeric(30,12),
  tick_volume numeric(30,12),
  volume_source text not null check (volume_source in ('PROVIDER_REPORTED','TICK_COUNT','UNAVAILABLE')),
  close_evidence text not null check (close_evidence = 'PROVIDER_ISOPEN_FALSE'),
  created_at timestamptz not null default now(),
  constraint market_candles_positive_duration check (opened_at < closed_at),
  constraint market_candles_valid_ohlc check (
    high >= greatest(open, close, low)
    and low <= least(open, close, high)
    and high >= low
  ),
  constraint market_candles_nonnegative_volume check (
    (volume is null or volume >= 0)
    and (tick_volume is null or tick_volume >= 0)
  ),
  constraint market_candles_owner_idempotency_unique unique (owner_id, idempotency_key)
);

create index market_candles_owner_series_time_idx
  on public.market_candles (owner_id, symbol, timeframe, closed_at desc);

alter table public.market_candles enable row level security;

grant select, insert on table public.market_candles to authenticated;

create policy "Users can read their own archived candles"
  on public.market_candles
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Users can insert their own archived candles"
  on public.market_candles
  for insert
  to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Users can receive their own market candle broadcasts"
  on realtime.messages
  for select
  to authenticated
  using (
    extension = 'broadcast'
    and realtime.topic() = 'user:' || (select auth.uid())::text || ':market-candles'
  );

create policy "Users can send their own market candle broadcasts"
  on realtime.messages
  for insert
  to authenticated
  with check (
    extension = 'broadcast'
    and realtime.topic() = 'user:' || (select auth.uid())::text || ':market-candles'
  );

import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { ClosedCandleEvent } from './candle-archive.js';
import type { Database } from './database.types';

export type CandleArchiveState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ARCHIVE_ONLY';

export class SupabaseCandleBridge {
  private channel: RealtimeChannel | null = null;
  private userId: string | null = null;
  private channelReady = false;
  private connectPromise: Promise<CandleArchiveState> | null = null;
  private readonly client: SupabaseClient<Database>;
  private readonly onState: (state: CandleArchiveState) => void;

  constructor(
    client: SupabaseClient<Database>,
    onState: (state: CandleArchiveState) => void = () => {},
  ) {
    this.client = client;
    this.onState = onState;
  }

  connect(): Promise<CandleArchiveState> {
    if (this.connectPromise) return this.connectPromise;
    this.connectPromise = this.connectInternal().finally(() => {
      this.connectPromise = null;
    });
    return this.connectPromise;
  }

  private async connectInternal(): Promise<CandleArchiveState> {
    this.onState('CONNECTING');
    const { data, error } = await this.client.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error('Sign in to connect the private candle archive.');

    if (this.userId === data.user.id && this.channel) {
      const state = this.channelReady ? 'CONNECTED' : 'ARCHIVE_ONLY';
      this.onState(state);
      return state;
    }

    if (this.channel) await this.client.removeChannel(this.channel);
    this.userId = data.user.id;
    this.channelReady = false;

    const channel = this.client.channel(`user:${data.user.id}:market-candles`, {
      config: {
        private: true,
        broadcast: { ack: true, self: false },
      },
    });
    this.channel = channel;

    const state = await new Promise<CandleArchiveState>((resolve) => {
      let settled = false;
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.channelReady = true;
          this.onState('CONNECTED');
          if (!settled) {
            settled = true;
            resolve('CONNECTED');
          }
          return;
        }

        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.channelReady = false;
          this.onState('ARCHIVE_ONLY');
          if (!settled) {
            settled = true;
            resolve('ARCHIVE_ONLY');
          }
        }
      });
    });
    this.onState(state);
    return state;
  }

  async publish(events: readonly ClosedCandleEvent[]): Promise<void> {
    if (!events.length) return;
    if (!this.userId) await this.connect();
    if (!this.userId) throw new Error('No authenticated Supabase user is available.');

    const userId = this.userId;
    const rows = events.map((event) => ({
      owner_id: userId,
      idempotency_key: event.idempotencyKey,
      provider: event.provider,
      feed: event.feed,
      symbol: event.symbol,
      timeframe: event.timeframe,
      opened_at: event.openedAt,
      closed_at: event.closedAt,
      observed_at: event.observedAt,
      open: event.open,
      high: event.high,
      low: event.low,
      close: event.close,
      volume: event.volume,
      tick_volume: event.tickVolume,
      volume_source: event.volumeSource,
      close_evidence: event.closeEvidence,
    }));

    const { error } = await this.client
      .from('market_candles')
      .upsert(rows, { onConflict: 'owner_id,idempotency_key', ignoreDuplicates: true });
    if (error) throw error;

    if (this.channel && this.channelReady) {
      const latest = events.reduce((a, b) => a.closedAt >= b.closedAt ? a : b);
      const result = await this.channel.send({
        type: 'broadcast',
        event: 'candles_archived',
        payload: {
          symbol: latest.symbol,
          timeframe: latest.timeframe,
          count: events.length,
          latestClosedAt: latest.closedAt,
        },
      });
      if (result !== 'ok') this.onState('ARCHIVE_ONLY');
    }
  }

  async disconnect(): Promise<void> {
    const channel = this.channel;
    this.channel = null;
    this.userId = null;
    this.channelReady = false;
    if (channel) await this.client.removeChannel(channel);
    this.onState('DISCONNECTED');
  }
}

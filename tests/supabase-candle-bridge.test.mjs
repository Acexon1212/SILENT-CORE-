import test from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseCandleBridge } from '../src/feeds/supabase-candle-bridge.ts';
import { toClosedCandleEvent } from '../src/feeds/candle-archive.ts';

const event = toClosedCandleEvent({
  time: 1_765_785_600,
  open: 100,
  high: 105,
  low: 99,
  close: 103,
  volume: null,
  tickVolume: 37,
  volumeType: 'TICK_COUNT',
  isClosed: true,
}, 'EURUSD', '5m', 'BiQuote', new Date('2026-12-15T19:00:00Z'));

function fakeClient(subscribeStatus = 'SUBSCRIBED') {
  const calls = { topic: null, config: null, rows: null, options: null, broadcast: null, removed: false, emitStatus: null, emitObserverStatus:null, observerReceives:0 };
  const channels=[];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'user-123' } }, error: null }) },
    channel(topic, options) {
      calls.topic=topic; calls.config=options.config;
      const index=channels.length;
      const channel={
        receive:null,
        on(_type,_filter,callback){this.receive=callback;return this;},
        subscribe(callback){
          if(index===0) calls.emitStatus=callback; else calls.emitObserverStatus=callback;
          callback(subscribeStatus);return this;
        },
        async send(payload){
          calls.broadcast=payload;
          if(index===0&&channels[1]?.receive){channels[1].receive({payload:payload.payload});calls.observerReceives++;}
          return 'ok';
        },
      };
      channels.push(channel);
      return channel;
    },
    async removeChannel(){calls.removed=true;},
    from(table){
      assert.equal(table,'market_candles');
      return {async upsert(rows,options){calls.rows=rows;calls.options=options;return {error:null};}};
    },
  };
  return {client,calls};
}

test('persists only authenticated-owner rows and broadcasts on a private channel', async () => {
  assert.ok(event);
  const { client, calls } = fakeClient();
  const states = [];
  const bridge = new SupabaseCandleBridge(client, (state) => states.push(state));
  await bridge.publish([event]);

  assert.equal(calls.topic, 'user:user-123:market-candles');
  assert.deepEqual(calls.config, { private: true, broadcast: { ack: true, self: false } });
  assert.equal(calls.rows[0].owner_id, 'user-123');
  assert.equal(calls.rows[0].idempotency_key, event.idempotencyKey);
  assert.equal(calls.rows[0].volume, null);
  assert.equal(calls.rows[0].tick_volume, 37);
  assert.deepEqual(calls.options, { onConflict: 'owner_id,idempotency_key', ignoreDuplicates: true });
  assert.equal(calls.broadcast.event, 'candles_archived');
  assert.equal(calls.broadcast.payload.count, 1);
  assert.ok(states.includes('CONNECTED'));
  assert.equal(calls.observerReceives,1);
  assert.equal(bridge.getRealtimeDiagnostics().receivedBroadcasts,1);
});

test('keeps durable persistence available when private Realtime authorization is not ready', async () => {
  assert.ok(event);
  const { client, calls } = fakeClient('CHANNEL_ERROR');
  const bridge = new SupabaseCandleBridge(client);
  await bridge.publish([event]);
  assert.equal(calls.rows.length, 1);
  assert.equal(calls.broadcast, null);
});

test('removes the private channel and clears the authenticated owner on disconnect', async () => {
  const { client, calls } = fakeClient();
  const bridge = new SupabaseCandleBridge(client);
  await bridge.connect();
  await bridge.disconnect();
  assert.equal(calls.removed, true);
});


test('updates archive state after disconnect and successful automatic reconnection', async () => {
  assert.ok(event);
  const { client, calls } = fakeClient();
  const states = [];
  const bridge = new SupabaseCandleBridge(client, (state) => states.push(state));

  assert.equal(await bridge.connect(), 'CONNECTED');
  calls.emitStatus('CHANNEL_ERROR');
  assert.equal(states.at(-1), 'ARCHIVE_ONLY');

  calls.broadcast = null;
  await bridge.publish([event]);
  assert.equal(calls.rows.length, 1);
  assert.equal(calls.broadcast, null);

  calls.emitStatus('SUBSCRIBED');
  assert.equal(states.at(-1), 'CONNECTED');
  await bridge.publish([event]);
  assert.equal(calls.broadcast.event, 'candles_archived');
});

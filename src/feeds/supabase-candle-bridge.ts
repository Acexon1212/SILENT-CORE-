import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { ClosedCandleEvent } from './candle-archive.js';
import type { Database } from './database.types';

export type CandleArchiveState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ARCHIVE_ONLY';
export type CandleBroadcastNotice = { symbol:string; timeframe:string; count:number; latestClosedAt:string; receivedAt:string };

export class SupabaseCandleBridge {
  private channel: RealtimeChannel | null = null;
  private observerChannel: RealtimeChannel | null = null;
  private userId: string | null = null;
  private channelReady = false;
  private observerReady = false;
  private connectPromise: Promise<CandleArchiveState> | null = null;
  private readonly client: SupabaseClient<Database>;
  private readonly onState: (state: CandleArchiveState) => void;
  private readonly onBroadcast: (notice:CandleBroadcastNotice) => void;
  private receivedBroadcasts = 0;
  private lastBroadcast: CandleBroadcastNotice | null = null;

  constructor(
    client: SupabaseClient<Database>,
    onState: (state: CandleArchiveState) => void = () => {},
    onBroadcast: (notice:CandleBroadcastNotice) => void = () => {},
  ) {
    this.client = client;
    this.onState = onState;
    this.onBroadcast = onBroadcast;
  }

  getRealtimeDiagnostics() {
    return { receivedBroadcasts:this.receivedBroadcasts, lastBroadcast:this.lastBroadcast,
      senderSubscribed:this.channelReady, observerSubscribed:this.observerReady };
  }

  connect(): Promise<CandleArchiveState> {
    if (this.connectPromise) return this.connectPromise;
    this.connectPromise = this.connectInternal().finally(() => { this.connectPromise = null; });
    return this.connectPromise;
  }

  private async connectInternal(): Promise<CandleArchiveState> {
    this.onState('CONNECTING');
    const { data, error } = await this.client.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error('Sign in to connect the private candle archive.');

    if (this.userId === data.user.id && this.channel && this.observerChannel) {
      const state = this.channelReady && this.observerReady ? 'CONNECTED' : 'ARCHIVE_ONLY';
      this.onState(state);
      return state;
    }

    if (this.channel) await this.client.removeChannel(this.channel);
    if (this.observerChannel) await this.client.removeChannel(this.observerChannel);
    this.userId = data.user.id;
    this.channelReady = false;
    this.observerReady = false;
    const topic = `user:${data.user.id}:market-candles`;
    const config = { private:true, broadcast:{ack:true,self:false} } as const;
    const sender = this.client.channel(topic,{config});
    const observer = this.client.channel(topic,{config:{private:true,broadcast:{ack:true,self:false}}});
    this.channel = sender;
    this.observerChannel = observer;

    const senderReady = new Promise<boolean>((resolve) => {
      let settled=false;
      const timer=setTimeout(()=>{if(!settled){settled=true;resolve(false);}},12_000);
      sender.subscribe((status) => {
        if(status==='SUBSCRIBED'){
          this.channelReady=true;
          if(!settled){settled=true;clearTimeout(timer);resolve(true);} else this.onState(this.observerReady?'CONNECTED':'ARCHIVE_ONLY');
        } else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
          this.channelReady=false;
          if(!settled){settled=true;clearTimeout(timer);resolve(false);} else this.onState('ARCHIVE_ONLY');
        }
      });
    });
    const observerReady = new Promise<boolean>((resolve) => {
      let settled=false;
      const timer=setTimeout(()=>{if(!settled){settled=true;resolve(false);}},12_000);
      observer.on('broadcast',{event:'candles_archived'},(message) => {
        const payload = message?.payload as Partial<CandleBroadcastNotice> | undefined;
        if(!payload || typeof payload.symbol!=='string' || typeof payload.timeframe!=='string' ||
          typeof payload.count!=='number' || typeof payload.latestClosedAt!=='string') return;
        const notice:CandleBroadcastNotice={symbol:payload.symbol,timeframe:payload.timeframe,count:payload.count,
          latestClosedAt:payload.latestClosedAt,receivedAt:new Date().toISOString()};
        this.receivedBroadcasts+=1;
        this.lastBroadcast=notice;
        this.onBroadcast(notice);
      });
      observer.subscribe((status) => {
        if(status==='SUBSCRIBED'){
          this.observerReady=true;
          if(!settled){settled=true;clearTimeout(timer);resolve(true);} else this.onState(this.channelReady?'CONNECTED':'ARCHIVE_ONLY');
        } else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
          this.observerReady=false;
          if(!settled){settled=true;clearTimeout(timer);resolve(false);} else this.onState('ARCHIVE_ONLY');
        }
      });
    });
    const [senderOk,observerOk]=await Promise.all([senderReady,observerReady]);
    const state=senderOk&&observerOk?'CONNECTED':'ARCHIVE_ONLY';
    this.onState(state);
    return state;
  }

  async publish(events: readonly ClosedCandleEvent[]): Promise<void> {
    if (!events.length) return;
    await this.connect();
    if (!this.userId) throw new Error('No authenticated Supabase user is available.');
    const userId = this.userId;
    const rows = events.map((event) => ({
      owner_id:userId,idempotency_key:event.idempotencyKey,provider:event.provider,feed:event.feed,
      symbol:event.symbol,timeframe:event.timeframe,opened_at:event.openedAt,closed_at:event.closedAt,
      observed_at:event.observedAt,open:event.open,high:event.high,low:event.low,close:event.close,
      volume:event.volume,tick_volume:event.tickVolume,volume_source:event.volumeSource,close_evidence:event.closeEvidence,
    }));
    const { error } = await this.client.from('market_candles').upsert(rows,{onConflict:'owner_id,idempotency_key',ignoreDuplicates:true});
    if(error) throw error;
    if(this.channel&&this.channelReady){
      const latest=events.reduce((a,b)=>a.closedAt>=b.closedAt?a:b);
      const result=await this.channel.send({type:'broadcast',event:'candles_archived',payload:{
        symbol:latest.symbol,timeframe:latest.timeframe,count:events.length,latestClosedAt:latest.closedAt,
      }});
      if(result!=='ok') this.onState('ARCHIVE_ONLY');
    }
  }

  async disconnect(): Promise<void> {
    const sender=this.channel,observer=this.observerChannel;
    this.channel=null;this.observerChannel=null;this.userId=null;
    this.channelReady=false;this.observerReady=false;
    if(sender) await this.client.removeChannel(sender);
    if(observer) await this.client.removeChannel(observer);
    this.onState('DISCONNECTED');
  }
}

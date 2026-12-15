const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function atr(bars, period = 14) {
  if (bars.length < period + 1) return null;
  const ranges = [];
  for (let i = bars.length - period; i < bars.length; i++) {
    const b = bars[i], prev = bars[i - 1];
    ranges.push(Math.max(b.high - b.low, Math.abs(b.high - prev.close), Math.abs(b.low - prev.close)));
  }
  const value = ranges.reduce((a, b) => a + b, 0) / ranges.length;
  return finite(value) && value > 0 ? value : null;
}

function validBars(bars) {
  if (!Array.isArray(bars)) return [];
  return bars.filter((b) => b && b.isClosed === true &&
    [b.time,b.open,b.high,b.low,b.close].every(finite) &&
    b.high >= Math.max(b.open,b.close) && b.low <= Math.min(b.open,b.close) && b.high >= b.low)
    .slice().sort((a,b)=>a.time-b.time);
}

function makeZones(levels, width) {
  const sorted = levels.filter((x)=>x && finite(x.price)).slice().sort((a,b)=>a.price-b.price);
  const zones = [];
  for (const level of sorted) {
    const last = zones.at(-1);
    if (last && Math.abs(level.price-last.midpoint) <= width) {
      last.levels.push(level);
      last.low = Math.min(last.low,level.price-width);
      last.high = Math.max(last.high,level.price+width);
      last.midpoint = last.levels.reduce((sum,x)=>sum+x.price,0)/last.levels.length;
    } else zones.push({low:level.price-width,high:level.price+width,midpoint:level.price,levels:[level]});
  }
  return zones;
}

function momentumAllows(direction, technical) {
  if (!technical || !finite(technical.rsi14) || !finite(technical.macdHistogram)) return {allowed:true,available:false,reason:'Momentum unavailable; not used as a gate.'};
  const allowed = direction === 'bullish'
    ? technical.rsi14 >= 50 && technical.macdHistogram > 0
    : technical.rsi14 <= 50 && technical.macdHistogram < 0;
  return {allowed,available:true,reason:allowed?'RSI and MACD histogram agree with setup.':'RSI / MACD momentum conflicts with setup.'};
}

function volumeConfirmation(bars, reliable) {
  if (!reliable) return {available:false,confirmed:false,ratio:null,reason:'Provider volume semantics are not independently verified; volume is excluded.'};
  if (bars.length < 21 || !finite(bars.at(-1).volume)) return {available:false,confirmed:false,ratio:null,reason:'Reliable volume history is insufficient.'};
  const prior = bars.slice(-21,-1).map(x=>x.volume).filter(finite);
  if (prior.length < 15) return {available:false,confirmed:false,ratio:null,reason:'Reliable volume baseline is insufficient.'};
  const average = prior.reduce((a,b)=>a+b,0)/prior.length;
  const ratio = average > 0 ? bars.at(-1).volume/average : null;
  return {available:true,confirmed:finite(ratio)&&ratio>=1.25,ratio,reason:finite(ratio)&&ratio>=1.25?'Volume is at least 1.25x its 20-bar average.':'No qualifying volume expansion.'};
}

/**
 * Deterministic pivot reaction engine. Only provider-confirmed closed candles
 * are accepted. It proposes a plan only when two forward pivot targets exist.
 */
export function analyzePivotReaction(input) {
  const bars = validBars(input?.bars ?? []);
  const levels = (input?.levels ?? []).filter(x=>x&&finite(x.price));
  const asOf = input?.asOf;
  if (!finite(asOf)) return {state:'WAIT',stage:'UNASSESSED',reason:'A finite as-of timestamp is required.',direction:'neutral',setup:null,plan:null};
  if (bars.length < 30) return {state:'WAIT',stage:'UNASSESSED',reason:`Only ${bars.length}/30 closed execution candles are available.`,direction:'neutral',setup:null,plan:null};
  if (!bars.every((b)=>b.time<=asOf)) return {state:'WAIT',stage:'UNASSESSED',reason:'Execution history contains a candle after the analysis cutoff.',direction:'neutral',setup:null,plan:null};
  const latest = bars.at(-1);
  const maxAge = (input.intervalSeconds ?? 300)*3;
  if (asOf-latest.time > maxAge || latest.time-asOf > 60) return {state:'WAIT',stage:'STALE',reason:'Latest execution candle is stale or future-dated.',direction:'neutral',setup:null,plan:null};
  if (!['bullish','bearish'].includes(input.contextDirection)) return {state:'WAIT',stage:'BIAS',reason:'Higher-timeframe context has no directional bias.',direction:'neutral',setup:null,plan:null};
  if (levels.length < 3) return {state:'WAIT',stage:'LEVELS',reason:'At least three confirmed daily / weekly pivot levels are required.',direction:'neutral',setup:null,plan:null};
  const volatility = atr(bars);
  if (!volatility) return {state:'WAIT',stage:'VOLATILITY',reason:'ATR could not be established from closed execution candles.',direction:'neutral',setup:null,plan:null};
  const zoneWidth = Math.max(volatility*0.12,Math.abs(latest.close)*0.00005);
  const zones = makeZones(levels,zoneWidth);
  const direction = input.contextDirection;
  const supportZones = zones.filter(z=>z.midpoint<latest.close);
  const resistanceZones = zones.filter(z=>z.midpoint>latest.close);
  const candidates = direction==='bullish' ? supportZones : resistanceZones;
  const recent = bars.slice(-10);
  const touched = candidates.filter(z=>recent.some(b=>b.low<=z.high&&b.high>=z.low));
  if (!touched.length) return {state:'WAIT',stage:'WAITING_FOR_ARRIVAL',reason:'Price has not entered a relevant pivot zone in the last 10 closed candles.',direction,setup:null,plan:null};
  const zone = touched.sort((a,b)=>Math.abs(a.midpoint-latest.close)-Math.abs(b.midpoint-latest.close))[0];
  let setup = null;
  // Bounce: reaction candle must reject the zone and close back through its midpoint.
  const body = Math.abs(latest.close-latest.open);
  const lowerWick = Math.min(latest.open,latest.close)-latest.low;
  const upperWick = latest.high-Math.max(latest.open,latest.close);
  if (direction==='bullish' && latest.close>latest.open && latest.close>zone.midpoint && lowerWick>=Math.max(body*1.1,volatility*0.08)) {
    setup={type:'PIVOT_BOUNCE',triggerTime:latest.time,zone};
  } else if (direction==='bearish' && latest.close<latest.open && latest.close<zone.midpoint && upperWick>=Math.max(body*1.1,volatility*0.08)) {
    setup={type:'PIVOT_BOUNCE',triggerTime:latest.time,zone};
  }
  // Breakout + retest: breakout must precede the retest; the retest is the latest closed candle.
  if (!setup && bars.length>=4) {
    for(let i=bars.length-3;i>=Math.max(1,bars.length-9);i--){
      const breakout=bars[i], previous=bars[i-1];
      const edge=direction==='bullish'?zone.high:zone.low;
      const broke=direction==='bullish'
        ? previous.close<=edge&&breakout.close>edge+volatility*0.15&&breakout.close>breakout.open
        : previous.close>=edge&&breakout.close<edge-volatility*0.15&&breakout.close<breakout.open;
      if(!broke) continue;
      const retest=latest;
      const holds=direction==='bullish'
        ? retest.low<=edge+volatility*0.18&&retest.close>edge&&retest.close>retest.open
        : retest.high>=edge-volatility*0.18&&retest.close<edge&&retest.close<retest.open;
      if(holds){setup={type:'BREAKOUT_RETEST',triggerTime:retest.time,zone,breakoutTime:breakout.time};break;}
    }
  }
  if (!setup) return {state:'WAIT',stage:'ZONE_ARRIVED',reason:'Price reached a pivot zone, but no closed-candle bounce or breakout-retest trigger is confirmed.',direction,setup:null,plan:null};
  const momentum=momentumAllows(direction,input.technical);
  if(!momentum.allowed) return {state:'WAIT',stage:'MOMENTUM_CONFLICT',reason:momentum.reason,direction,setup,plan:null,momentum};
  const volume=volumeConfirmation(bars,input.volumeReliable===true);
  const entry=latest.close;
  const candidatesTargets=levels.map(x=>x.price).filter(p=>direction==='bullish'?p>entry:p<entry).sort((a,b)=>direction==='bullish'?a-b:b-a);
  const recentBars=bars.slice(-4);
  const structuralStop=direction==='bullish'?Math.min(...recentBars.map(x=>x.low))-volatility*0.12:Math.max(...recentBars.map(x=>x.high))+volatility*0.12;
  const stop=direction==='bullish'?Math.min(structuralStop,zone.low-volatility*0.1):Math.max(structuralStop,zone.high+volatility*0.1);
  const risk=Math.abs(entry-stop);
  if(!finite(risk)||risk<=0) return {state:'WAIT',stage:'RISK',reason:'Invalid stop geometry; no trade plan can be formed.',direction,setup,plan:null,momentum,volume};
  const targets=candidatesTargets.slice(0,2);
  if(targets.length<2) return {state:'WAIT',stage:'TARGETS',reason:'Two confirmed forward pivot targets are not available; trade plan withheld.',direction,setup,plan:null,momentum,volume};
  const reward=Math.abs(targets[0]-entry);
  if(reward/risk<1.0) return {state:'WAIT',stage:'RISK_REWARD',reason:'First pivot target is less than 1:1 reward-to-risk; plan withheld.',direction,setup,plan:null,momentum,volume};
  return {state:'SIGNAL',stage:'QUALIFIED',direction,reason:`${setup.type==='PIVOT_BOUNCE'?'Confirmed pivot bounce':'Confirmed breakout and retest'} with ${direction} higher-timeframe bias.`,setup:{type:setup.type,triggerTime:setup.triggerTime,zoneLow:zone.low,zoneHigh:zone.high,levels:zone.levels},plan:{entry,tp1:targets[0],tp2:targets[1],sl:stop,riskReward1:reward/risk,asOf,source:'Closed provider candles + confirmed daily/weekly pivot levels'},momentum,volume};
}

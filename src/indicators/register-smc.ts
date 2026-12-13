import 'openalgo-charts/indicators';
import { hasIndicator, registerIndicator, type Bar } from 'openalgo-charts';
import {
  detectEqualLevels, detectFairValueGaps, detectOrderBlocks, detectPivots,
  detectStructure, premiumDiscount,
} from './engine.js';

const placeholder = (bars: readonly Bar[]) => bars.map(() => null);
const intervalSeconds = (bars: readonly Bar[]) => {
  const tail = bars.slice(-20);
  const deltas = tail.slice(1).map((bar, i) => bar.time - tail[i].time).filter((n) => n > 0);
  return deltas.length ? deltas.sort((a,b)=>a-b)[Math.floor(deltas.length/2)] : 60;
};
const register = (descriptor: Parameters<typeof registerIndicator>[0]) => {
  if (!hasIndicator(descriptor.id)) registerIndicator(descriptor);
};

register({
  id: 'sc-market-structure', name: 'SC Market Structure (BOS / CHoCH)',
  category: 'Institutional', placement: 'onchart', markerAnchor: 'price',
  inputs: [
    { key:'internalLeft', type:'number', label:'Internal left bars', default:2, min:1, max:20 },
    { key:'internalRight', type:'number', label:'Internal confirmation bars', default:2, min:1, max:20 },
    { key:'swingLeft', type:'number', label:'Swing left bars', default:25, min:2, max:100 },
    { key:'swingRight', type:'number', label:'Swing confirmation bars', default:25, min:2, max:100 },
    { key:'showSwing', type:'boolean', label:'Show swing labels and strong/weak levels', default:true },
  ],
  plots:[{key:'placeholder',type:'line',title:'SMC Structure',style:{color:'transparent'}}],
  calc(bars) { return { placeholder:placeholder(bars) }; },
  markers({bars, settings}) {
    const structure=detectStructure(bars,{internalLeft:Number(settings.internalLeft),internalRight:Number(settings.internalRight),swingLeft:Number(settings.swingLeft),swingRight:Number(settings.swingRight)});
    return structure.events.map((event) => ({
      time:event.time, position:event.direction==='bullish'?'belowBar':'aboveBar',
      shape:event.direction==='bullish'?'labelUp':'labelDown', size:'small',
      color:event.direction==='bullish'?'#22b889':'#e36b78', text:event.type, overlay:true,
    }));
  },
  draws({bars, settings}) {
    if (!settings.showSwing) return [];
    const structure=detectStructure(bars,{internalLeft:Number(settings.internalLeft),internalRight:Number(settings.internalRight),swingLeft:Number(settings.swingLeft),swingRight:Number(settings.swingRight)});
    const {highs,lows}=structure.swing;
    const items: Array<Record<string, unknown>> = [];
    const latestHigh=highs.at(-1); const previousHigh=highs.at(-2);
    const latestLow=lows.at(-1); const previousLow=lows.at(-2);
    if (latestHigh) items.push({kind:'label' as const,overlay:true,at:{time:latestHigh.time,price:latestHigh.price},text:previousHigh?(latestHigh.price>previousHigh.price?'HH':'LH'):'SH',color:'#e2a65c',fontSize:10});
    if (latestLow) items.push({kind:'label' as const,overlay:true,at:{time:latestLow.time,price:latestLow.price},text:previousLow?(latestLow.price>previousLow.price?'HL':'LL'):'SL',color:'#66b9a1',fontSize:10});
    const tail=bars.at(-1); if(!tail) return items as never[];
    const step=intervalSeconds(bars);
    const strong=structure.bias==='bullish'?latestLow:structure.bias==='bearish'?latestHigh:null;
    const weak=structure.bias==='bullish'?latestHigh:structure.bias==='bearish'?latestLow:null;
    if(strong) items.push({kind:'line' as const,overlay:true,from:{time:strong.time,price:strong.price},to:{time:tail.time+step*20,price:strong.price},color:'#28a77d',lineStyle:'dashed'});
    if(weak) items.push({kind:'line' as const,overlay:true,from:{time:weak.time,price:weak.price},to:{time:tail.time+step*20,price:weak.price},color:'#d69a54',lineStyle:'dotted'});
    return items as never[];
  },
});

register({
  id:'sc-fair-value-gaps',name:'SC Fair Value Gaps',category:'Institutional',placement:'onchart',
  inputs:[
    {key:'atrPeriod',type:'number',label:'ATR period',default:14,min:2,max:100},
    {key:'minAtr',type:'number',label:'Minimum gap (ATR)',default:0,min:0,max:5,step:0.05},
    {key:'extendBars',type:'number',label:'Extend right (bars)',default:30,min:0,max:500},
    {key:'showMitigated',type:'boolean',label:'Show mitigated gaps',default:false},
  ],
  plots:[{key:'placeholder',type:'line',title:'Fair Value Gaps',style:{color:'transparent'}}],
  calc(bars){return {placeholder:placeholder(bars)};},
  draws({bars,settings}){
    const last=bars.at(-1);if(!last)return [];
    const gaps=detectFairValueGaps(bars,{atrPeriod:Number(settings.atrPeriod),minAtr:Number(settings.minAtr)});
    const step=intervalSeconds(bars);const end=last.time+step*Number(settings.extendBars);
    return gaps.filter((gap)=>settings.showMitigated||!gap.mitigated).slice(-80).map((gap)=>({
      kind:'box' as const,overlay:true,from:{time:gap.formedAt,price:gap.high},to:{time:Math.max(end,gap.formedAt+step),price:gap.low},
      color:gap.direction==='bullish'?'#1ca981':'#d65d70',fillColor:gap.direction==='bullish'?'#1ca981':'#d65d70',
      opacity:gap.mitigated?0.035:0.11,text:gap.direction==='bullish'?'Bullish FVG':'Bearish FVG',
    }));
  },
});

register({
  id:'sc-order-blocks',name:'SC Order Blocks',category:'Institutional',placement:'onchart',
  inputs:[
    {key:'atrPeriod',type:'number',label:'ATR period',default:14,min:2,max:100},
    {key:'displacementAtr',type:'number',label:'Displacement threshold (ATR)',default:0.8,min:0,max:5,step:0.1},
    {key:'searchBack',type:'number',label:'Search opposing candle (bars)',default:12,min:1,max:100},
    {key:'extendBars',type:'number',label:'Extend right (bars)',default:40,min:0,max:500},
    {key:'showMitigated',type:'boolean',label:'Show mitigated blocks',default:false},
  ],
  plots:[{key:'placeholder',type:'line',title:'Order Blocks',style:{color:'transparent'}}],
  calc(bars){return {placeholder:placeholder(bars)};},
  draws({bars,settings}){
    const last=bars.at(-1);if(!last)return [];
    const structure=detectStructure(bars);
    const blocks=detectOrderBlocks(bars,structure,{atrPeriod:Number(settings.atrPeriod),displacementAtr:Number(settings.displacementAtr),searchBack:Number(settings.searchBack)});
    const step=intervalSeconds(bars);const end=last.time+step*Number(settings.extendBars);
    return blocks.filter((block)=>settings.showMitigated||!block.mitigated).slice(-40).map((block)=>({
      kind:'box' as const,overlay:true,from:{time:block.sourceTime,price:block.high},to:{time:Math.max(end,block.formedAt+step),price:block.low},
      color:block.direction==='bullish'?'#229d80':'#c95d72',fillColor:block.direction==='bullish'?'#229d80':'#c95d72',
      opacity:block.mitigated?0.035:0.13,text:block.direction==='bullish'?'Bullish OB':'Bearish OB',
    }));
  },
});

register({
  id:'sc-equal-liquidity',name:'SC Equal Highs / Lows',category:'Institutional',placement:'onchart',
  inputs:[
    {key:'left',type:'number',label:'Pivot left bars',default:2,min:1,max:20},
    {key:'right',type:'number',label:'Confirmation bars',default:2,min:1,max:20},
    {key:'threshold',type:'number',label:'Relative tolerance',default:0.001,min:0.0001,max:0.02,step:0.0001},
    {key:'lookback',type:'number',label:'Maximum bars between levels',default:50,min:2,max:500},
  ],
  plots:[{key:'placeholder',type:'line',title:'Equal Highs / Lows',style:{color:'transparent'}}],
  calc(bars){return {placeholder:placeholder(bars)};},
  draws({bars,settings}){
    const last=bars.at(-1);if(!last)return [];
    const pivots=detectPivots(bars,Number(settings.left),Number(settings.right));
    const levels=detectEqualLevels(pivots,{threshold:Number(settings.threshold),lookback:Number(settings.lookback)});
    const step=intervalSeconds(bars);
    return levels.slice(-30).flatMap((level)=>[
      {kind:'line' as const,overlay:true,from:{time:level.first.time,price:level.price},to:{time:last.time+step*25,price:level.price},color:level.type==='EQH'?'#d9a04f':'#4f9fd4',lineStyle:'dotted'},
      {kind:'label' as const,overlay:true,at:{time:level.second.time,price:level.price},text:level.type,color:level.type==='EQH'?'#d9a04f':'#4f9fd4',fontSize:9},
    ]);
  },
});

register({
  id:'sc-premium-discount',name:'SC Premium / Discount Zones',category:'Institutional',placement:'onchart',
  inputs:[{key:'lookback',type:'number',label:'Range lookback',default:50,min:10,max:500}],
  plots:[{key:'placeholder',type:'line',title:'Premium / Discount',style:{color:'transparent'}}],
  calc(bars){return {placeholder:placeholder(bars)};},
  draws({bars,settings}){
    const lookback=Number(settings.lookback);
    const range=premiumDiscount(bars,lookback);
    const first=bars[Math.max(0,bars.length-lookback)];const last=bars.at(-1);
    if(!range||!first||!last)return [];
    const step=intervalSeconds(bars);const end=last.time+step*20;
    return [
      {kind:'box' as const,overlay:true,from:{time:first.time,price:range.high},to:{time:end,price:range.equilibrium},color:'#c95e72',fillColor:'#c95e72',opacity:0.07,text:'PREMIUM'},
      {kind:'box' as const,overlay:true,from:{time:first.time,price:range.equilibrium},to:{time:end,price:range.low},color:'#279b80',fillColor:'#279b80',opacity:0.07,text:'DISCOUNT'},
      {kind:'line' as const,overlay:true,from:{time:first.time,price:range.equilibrium},to:{time:end,price:range.equilibrium},color:'#b2bac5',lineStyle:'dashed'},
    ];
  },
});

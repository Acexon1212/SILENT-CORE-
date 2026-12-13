import 'openalgo-charts/indicators';
import { hasIndicator, registerIndicator, type Bar } from 'openalgo-charts';
import {
  detectBalancedPriceRanges, detectDisplacement, detectInverseFairValueGaps,
  detectOptimalTradeEntry, detectPreviousPeriodLevels, detectSessionLevels,
} from './engine.js';

const empty = (bars: readonly Bar[]) => bars.map(() => null);
const stepOf = (bars: readonly Bar[]) => {
  const ds=bars.slice(-20).slice(1).map((b,i)=>b.time-bars.slice(-20)[i].time).filter(n=>n>0).sort((a,b)=>a-b);
  return ds.length?ds[Math.floor(ds.length/2)]:60;
};
const add = (descriptor: Parameters<typeof registerIndicator>[0]) => {
  if(!hasIndicator(descriptor.id)) registerIndicator(descriptor);
};

add({
  id:'sc-inverse-fvg',name:'SC Inverse Fair Value Gaps (iFVG)',category:'Institutional',placement:'onchart',
  inputs:[
    {key:'atrPeriod',type:'number',label:'ATR period',default:14,min:2,max:100},
    {key:'minAtr',type:'number',label:'Minimum gap (ATR)',default:0,min:0,max:5,step:0.05},
    {key:'extendBars',type:'number',label:'Extend right (bars)',default:30,min:0,max:500},
    {key:'showMitigated',type:'boolean',label:'Show mitigated inversions',default:false},
  ],
  plots:[{key:'placeholder',type:'line',title:'Inverse FVG',style:{color:'transparent'}}],
  calc(bars){return {placeholder:empty(bars)};},
  draws({bars,settings}){
    const last=bars.at(-1);if(!last)return [];
    const zones=detectInverseFairValueGaps(bars,{atrPeriod:Number(settings.atrPeriod),minAtr:Number(settings.minAtr)});
    const step=stepOf(bars),end=last.time+step*Number(settings.extendBars);
    return zones.filter(z=>settings.showMitigated||!z.mitigated).slice(-50).map(z=>({
      kind:'box' as const,overlay:true,from:{time:z.formedAt,price:z.high},to:{time:Math.max(end,z.formedAt+step),price:z.low},
      color:z.direction==='bullish'?'#28a982':'#d65e75',fillColor:z.direction==='bullish'?'#28a982':'#d65e75',opacity:z.mitigated?0.035:0.15,
      text:z.direction==='bullish'?'Bullish iFVG':'Bearish iFVG',
    })) as never[];
  },
});
add({
  id:'sc-balanced-price-range',name:'SC Balanced Price Range (BPR)',category:'Institutional',placement:'onchart',
  inputs:[{key:'atrPeriod',type:'number',label:'ATR period',default:14,min:2,max:100},{key:'minAtr',type:'number',label:'Minimum gap (ATR)',default:0,min:0,max:5,step:0.05},{key:'extendBars',type:'number',label:'Extend right (bars)',default:30,min:0,max:500}],
  plots:[{key:'placeholder',type:'line',title:'Balanced Price Range',style:{color:'transparent'}}],
  calc(bars){return {placeholder:empty(bars)};},
  draws({bars,settings}){
    const last=bars.at(-1);if(!last)return [];
    const ranges=detectBalancedPriceRanges(bars,{atrPeriod:Number(settings.atrPeriod),minAtr:Number(settings.minAtr)});
    const step=stepOf(bars),end=last.time+step*Number(settings.extendBars);
    return ranges.filter(r=>!r.mitigated).slice(-40).map(r=>({kind:'box' as const,overlay:true,from:{time:r.formedAt,price:r.high},to:{time:Math.max(end,r.formedAt+step),price:r.low},color:'#9a83d6',fillColor:'#9a83d6',opacity:0.14,text:'BPR'})) as never[];
  },
});
add({
  id:'sc-displacement',name:'SC Displacement Candles',category:'Institutional',placement:'onchart',
  inputs:[{key:'atrPeriod',type:'number',label:'ATR period',default:14,min:2,max:100},{key:'multiplier',type:'number',label:'Body / ATR threshold',default:1.5,min:0.5,max:5,step:0.1},{key:'minBodyRatio',type:'number',label:'Minimum body / range',default:0.65,min:0.1,max:1,step:0.05}],
  plots:[{key:'placeholder',type:'line',title:'Displacement',style:{color:'transparent'}}],
  calc(bars){return {placeholder:empty(bars)};},
  markers({bars,settings}){
    return detectDisplacement(bars,{atrPeriod:Number(settings.atrPeriod),multiplier:Number(settings.multiplier),minBodyRatio:Number(settings.minBodyRatio)}).map(x=>({
      time:x.time,position:x.direction==='bullish'?'belowBar':'aboveBar',shape:x.direction==='bullish'?'arrowUp':'arrowDown',size:'small',
      color:x.direction==='bullish'?'#24b88a':'#e16a7b',text:'DISP',overlay:true,
    }));
  },
});
add({
  id:'sc-ote-zone',name:'SC Optimal Trade Entry (OTE)',category:'Institutional',placement:'onchart',
  inputs:[{key:'left',type:'number',label:'Pivot left bars',default:2,min:1,max:20},{key:'right',type:'number',label:'Pivot confirmation bars',default:2,min:1,max:20},{key:'extendBars',type:'number',label:'Extend right (bars)',default:40,min:0,max:500}],
  plots:[{key:'placeholder',type:'line',title:'OTE',style:{color:'transparent'}}],
  calc(bars){return {placeholder:empty(bars)};},
  draws({bars,settings}){
    const ote=detectOptimalTradeEntry(bars,{left:Number(settings.left),right:Number(settings.right)}),last=bars.at(-1);if(!ote||!last)return [];
    const end=last.time+stepOf(bars)*Number(settings.extendBars);
    return [
      {kind:'box' as const,overlay:true,from:{time:ote.swingEnd.time,price:ote.high},to:{time:end,price:ote.low},color:ote.direction==='bullish'?'#279d80':'#c75d70',fillColor:ote.direction==='bullish'?'#279d80':'#c75d70',opacity:0.12,text:ote.direction==='bullish'?'BULLISH OTE':'BEARISH OTE'},
      {kind:'line' as const,overlay:true,from:{time:ote.swingEnd.time,price:ote.equilibrium},to:{time:end,price:ote.equilibrium},color:'#b3bac4',lineStyle:'dashed'},
    ] as never[];
  },
});
add({
  id:'sc-session-levels',name:'SC Session Highs / Lows (UTC)',category:'Institutional',placement:'onchart',
  inputs:[{key:'showAsia',type:'boolean',label:'Asia 00:00–08:00 UTC',default:true},{key:'showLondon',type:'boolean',label:'London 07:00–16:00 UTC',default:true},{key:'showNewYork',type:'boolean',label:'New York 13:00–22:00 UTC',default:true},{key:'days',type:'number',label:'Recent session days',default:3,min:1,max:30}],
  plots:[{key:'placeholder',type:'line',title:'Session levels',style:{color:'transparent'}}],
  calc(bars){return {placeholder:empty(bars)};},
  draws({bars,settings}){
    const selected=[...(settings.showAsia?[{name:'ASIA',startHour:0,endHour:8}]:[]),...(settings.showLondon?[{name:'LONDON',startHour:7,endHour:16}]:[]),...(settings.showNewYork?[{name:'NEW YORK',startHour:13,endHour:22}]:[])];
    const sessions=detectSessionLevels(bars,{sessions:selected}).slice(-Number(settings.days)*3);
    return sessions.flatMap(x=>[
      {kind:'line' as const,overlay:true,from:{time:x.startTime,price:x.high},to:{time:x.endTime+stepOf(bars),price:x.high},color:'#d6a14f',lineStyle:'dotted'},
      {kind:'line' as const,overlay:true,from:{time:x.startTime,price:x.low},to:{time:x.endTime+stepOf(bars),price:x.low},color:'#4b9fd0',lineStyle:'dotted'},
      {kind:'label' as const,overlay:true,at:{time:x.endTime,price:x.high},text:x.name+' H',color:'#d6a14f',fontSize:9},
      {kind:'label' as const,overlay:true,at:{time:x.endTime,price:x.low},text:x.name+' L',color:'#4b9fd0',fontSize:9},
    ]) as never[];
  },
});
add({
  id:'sc-previous-period-levels',name:'SC Previous Day / Week / Month Levels',category:'Institutional',placement:'onchart',
  inputs:[{key:'showDaily',type:'boolean',label:'Previous day high / low',default:true},{key:'showWeekly',type:'boolean',label:'Previous week high / low',default:true},{key:'showMonthly',type:'boolean',label:'Previous month high / low',default:true}],
  plots:[{key:'placeholder',type:'line',title:'Previous period levels',style:{color:'transparent'}}],
  calc(bars){return {placeholder:empty(bars)};},
  draws({bars,settings}){
    const last=bars.at(-1);if(!last)return [];
    const groups=[...(settings.showDaily?detectPreviousPeriodLevels(bars,'day').slice(-1).map(x=>({...x,label:'PD'})):[]),...(settings.showWeekly?detectPreviousPeriodLevels(bars,'week').slice(-1).map(x=>({...x,label:'PW'})):[]),...(settings.showMonthly?detectPreviousPeriodLevels(bars,'month').slice(-1).map(x=>({...x,label:'PM'})):[])];
    const end=last.time+stepOf(bars)*30;
    return groups.flatMap(x=>[
      {kind:'line' as const,overlay:true,from:{time:x.startTime,price:x.high},to:{time:end,price:x.high},color:'#d6a14f',lineStyle:'dashed'},
      {kind:'line' as const,overlay:true,from:{time:x.startTime,price:x.low},to:{time:end,price:x.low},color:'#4b9fd0',lineStyle:'dashed'},
      {kind:'label' as const,overlay:true,at:{time:x.startTime,price:x.high},text:x.label+'H',color:'#d6a14f',fontSize:9},
      {kind:'label' as const,overlay:true,at:{time:x.startTime,price:x.low},text:x.label+'L',color:'#4b9fd0',fontSize:9},
    ]) as never[];
  },
});

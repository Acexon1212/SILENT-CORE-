export interface PivotReactionBar {time:number;open:number;high:number;low:number;close:number;volume?:number;isClosed?:boolean}
export interface PivotReactionLevel {price:number;period?:string;name?:string}
export interface PivotReactionResult {
  state:'WAIT'|'SIGNAL'; stage:string; direction:'bullish'|'bearish'|'neutral'; reason:string;
  setup?:{type:string;triggerTime:number;zoneLow:number;zoneHigh:number;levels:PivotReactionLevel[];breakoutTime?:number}|null;
  plan?:{entry:number;tp1:number;tp2:number;sl:number;riskReward1:number;asOf:number;source:string}|null;
  momentum?:{allowed:boolean;available:boolean;reason:string};
  volume?:{available:boolean;confirmed:boolean;ratio:number|null;reason:string};
}
export function analyzePivotReaction(input:{
  bars:PivotReactionBar[];levels:PivotReactionLevel[];asOf:number;
  contextDirection:'bullish'|'bearish'|'neutral';intervalSeconds?:number;
  volumeReliable?:boolean;technical?:{rsi14?:number;macdHistogram?:number};
}):PivotReactionResult;

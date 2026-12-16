export interface PivotReactionBar {time:number;open:number;high:number;low:number;close:number;volume?:number;isClosed?:boolean}
export interface PivotReactionLevel {price:number;period?:string;name?:string;family?:string;sourceTimeframe?:string}
export interface PivotReactionScore {
  score:number;state:'STRONG'|'QUALIFIED'|'WATCH'|'WEAK';
  minimumRequired?:number;
  components:{
    excursion:number;rejection:number;failed_extension_reclaim:number;
    confirmation_commitment:number;candle_efficiency:number;
  };
  confluence?:{
    operative_families:string[];
    other_intraday_periods:string[];
    macro_periods:string[];
    score_breakdown:{
      closed_candle_reaction:number;
      operative_family_alignment:number;
      other_intraday_alignment:number;
      daily_weekly_alignment:number;
    };
  };
  methodology:string;
}
export interface PivotReactionResult {
  state:'WAIT'|'SIGNAL'; stage:string; direction:'bullish'|'bearish'|'neutral'; reason:string;
  setup?:{
    type:string;triggerTime:number;zoneLow:number;zoneHigh:number;
    levels:PivotReactionLevel[];breakoutTime?:number;
    pivotFamilies?:string[];pivotPeriod?:string|null;
  }|null;
  plan?:{entry:number;tp1:number;tp2:number;sl:number;riskReward1:number;asOf:number;source:string}|null;
  pivotScore?:PivotReactionScore|null;
  momentum?:{allowed:boolean;available:boolean;reason:string};
  volume?:{available:boolean;confirmed:boolean;ratio:number|null;reason:string};
}
export function analyzePivotReaction(input:{
  bars:PivotReactionBar[];levels:PivotReactionLevel[];asOf:number;
  contextDirection:'bullish'|'bearish'|'neutral';intervalSeconds?:number;
  volumeReliable?:boolean;technical?:{rsi14?:number;macdHistogram?:number};
  primaryPeriod?:string;minimumPivotScore?:number;
}):PivotReactionResult;

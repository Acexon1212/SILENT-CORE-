export interface OHLCVBar { time:number; open:number; high:number; low:number; close:number; volume?:number }
export interface Pivot { index:number; time:number; price:number }
export interface StructureEvent { type:'BOS'|'CHoCH'; direction:'bullish'|'bearish'; level:number; time:number; confirmed:true }
export interface AnalysisSnapshot {
  bars:number; ready:boolean; reason?:string; lastTime?:number; close?:number;
  technical?:Record<string, unknown>;
  institutional?:{
    structure:{ bias:string; events:StructureEvent[]; internal:{highs:Pivot[];lows:Pivot[]}; swing:{highs:Pivot[];lows:Pivot[]}; latest:StructureEvent|null };
    pivots:{highs:Pivot[];lows:Pivot[]};
    equalLevels:Array<{type:'EQH'|'EQL';price:number;first:Pivot;second:Pivot;confirmed:true}>;
    fairValueGaps:Array<{direction:'bullish'|'bearish';low:number;high:number;formedAt:number;index:number;mitigated:boolean;mitigatedAt?:number}>;
    orderBlocks:Array<{direction:'bullish'|'bearish';low:number;high:number;formedAt:number;sourceTime:number;mitigated:boolean;mitigatedAt?:number}>;
    liquiditySweeps:Array<{direction:'bullish'|'bearish';level:number;time:number;confirmed:true}>;
    premiumDiscount:{high:number;low:number;equilibrium:number;close:number;zone:string}|null;
    inverseFairValueGaps:Array<{direction:'bullish'|'bearish';low:number;high:number;formedAt:number;sourceTime:number;index:number;mitigated:boolean;mitigatedAt?:number}>;
    balancedPriceRanges:Array<{low:number;high:number;formedAt:number;index:number;mitigated:boolean;mitigatedAt?:number}>;
    displacement:Array<{direction:'bullish'|'bearish';index:number;time:number;high:number;low:number;body:number;atr:number;confirmed:true}>;
    optimalTradeEntry:{direction:'bullish'|'bearish';swingStart:Pivot;swingEnd:Pivot;low:number;high:number;fib618:number;fib79:number;equilibrium:number;confirmed:true}|null;
    sessions:Array<{name:string;date:string;high:number;low:number;startTime:number;endTime:number}>;
    previousDayLevels:Array<{period:string;high:number;low:number;previousPeriod:string;startTime:number;confirmed:true}>;
    previousWeekLevels:Array<{period:string;high:number;low:number;previousPeriod:string;startTime:number;confirmed:true}>;
    previousMonthLevels:Array<{period:string;high:number;low:number;previousPeriod:string;startTime:number;confirmed:true}>;
  };
}
export function sma(values:number[],period:number):Array<number|null>;
export function ema(values:number[],period:number):Array<number|null>;
export function rsi(values:number[],period?:number):Array<number|null>;
export function macd(values:number[],fast?:number,slow?:number,signal?:number):{line:Array<number|null>;signal:Array<number|null>;histogram:Array<number|null>};
export function bollinger(values:number[],period?:number,deviations?:number):{middle:Array<number|null>;upper:Array<number|null>;lower:Array<number|null>};
export function atr(bars:readonly OHLCVBar[],period?:number):Array<number|null>;
export function vwap(bars:readonly OHLCVBar[]):Array<number|null>;
export function obv(bars:readonly OHLCVBar[]):number[];
export function stochastic(bars:readonly OHLCVBar[],period?:number,smooth?:number):{k:Array<number|null>;d:Array<number|null>};
export function cci(bars:readonly OHLCVBar[],period?:number):Array<number|null>;
export function williamsR(bars:readonly OHLCVBar[],period?:number):Array<number|null>;
export function mfi(bars:readonly OHLCVBar[],period?:number):Array<number|null>;
export function donchian(bars:readonly OHLCVBar[],period?:number):Array<{upper:number;lower:number}|null>;
export function keltner(bars:readonly OHLCVBar[],period?:number,multiplier?:number):{middle:Array<number|null>;upper:Array<number|null>;lower:Array<number|null>};
export function ichimoku(bars:readonly OHLCVBar[],conversion?:number,base?:number,span?:number):{tenkan:Array<number|null>;kijun:Array<number|null>;senkouA:Array<number|null>;senkouB:Array<number|null>;chikou:number[]};
export function detectPivots(bars:readonly OHLCVBar[],left?:number,right?:number):{highs:Pivot[];lows:Pivot[]};
export function detectStructure(bars:readonly OHLCVBar[],options?:Record<string,number>):NonNullable<AnalysisSnapshot['institutional']>['structure'];
export function detectFairValueGaps(bars:readonly OHLCVBar[],options?:Record<string,number>):NonNullable<AnalysisSnapshot['institutional']>['fairValueGaps'];
export function detectEqualLevels(pivots:{highs:Pivot[];lows:Pivot[]},options?:{threshold?:number;lookback?:number}):NonNullable<AnalysisSnapshot['institutional']>['equalLevels'];
export function detectOrderBlocks(bars:readonly OHLCVBar[],structure:NonNullable<AnalysisSnapshot['institutional']>['structure'],options?:Record<string,number>):NonNullable<AnalysisSnapshot['institutional']>['orderBlocks'];
export function detectLiquiditySweeps(bars:readonly OHLCVBar[],pivots:{highs:Pivot[];lows:Pivot[]}):NonNullable<AnalysisSnapshot['institutional']>['liquiditySweeps'];
export function detectInverseFairValueGaps(bars:readonly OHLCVBar[],options?:Record<string,number>):NonNullable<AnalysisSnapshot['institutional']>['inverseFairValueGaps'];
export function detectBalancedPriceRanges(bars:readonly OHLCVBar[],options?:Record<string,number>):NonNullable<AnalysisSnapshot['institutional']>['balancedPriceRanges'];
export function detectDisplacement(bars:readonly OHLCVBar[],options?:Record<string,number>):NonNullable<AnalysisSnapshot['institutional']>['displacement'];
export function detectOptimalTradeEntry(bars:readonly OHLCVBar[],options?:Record<string,number>):NonNullable<AnalysisSnapshot['institutional']>['optimalTradeEntry'];
export function detectSessionLevels(bars:readonly OHLCVBar[],options?:{sessions?:Array<{name:string;startHour:number;endHour:number}>}):NonNullable<AnalysisSnapshot['institutional']>['sessions'];
export function detectPreviousPeriodLevels(bars:readonly OHLCVBar[],period?:'day'|'week'|'month'):NonNullable<AnalysisSnapshot['institutional']>['previousDayLevels'];
export function premiumDiscount(bars:readonly OHLCVBar[],lookback?:number):NonNullable<AnalysisSnapshot['institutional']>['premiumDiscount'];
export function buildAnalysisSnapshot(bars:readonly OHLCVBar[],options?:Record<string,any>):AnalysisSnapshot;

import { rollDie, type RngState } from "./rng";

export interface DamageDie { readonly count:number; readonly sides:number; }
export interface DamageReduction { readonly sourceId:string; readonly amount:number; readonly priority:number; }
export interface DamageDefense {
  readonly immune?:boolean;
  readonly resistanceSourceIds?:readonly string[];
  readonly vulnerabilitySourceIds?:readonly string[];
  readonly reductions?:readonly DamageReduction[];
}
export interface DamagePacketInput {
  readonly damageType:string;
  readonly dice:readonly DamageDie[];
  readonly fixedModifier?:number;
  readonly critical?:boolean;
  readonly sourceId:string;
  readonly defense?:DamageDefense;
}
export interface DamagePacketResult {
  readonly damageType:string;
  readonly sourceId:string;
  readonly critical:boolean;
  readonly resistanceSourceIds:readonly string[];
  readonly vulnerabilitySourceIds:readonly string[];
  readonly diceFaces:readonly number[];
  readonly rolledDiceTotal:number;
  readonly fixedModifier:number;
  readonly rawDamage:number;
  readonly immune:boolean;
  readonly resistanceApplied:boolean;
  readonly vulnerabilityApplied:boolean;
  readonly afterMultiplier:number;
  readonly reductions:readonly {sourceId:string;amountApplied:number;priority:number}[];
  readonly amountAfterMitigation:number;
}
export interface DamageTypeRegistry { readonly rulesetVersion:string; readonly additionalTypes?:readonly string[]; }
export const CORE_DAMAGE_TYPES=Object.freeze(["bludgeoning","piercing","slashing","fire","cold","lightning","thunder","acid","poison","necrotic","radiant","psychic","force"] as const);
export interface DamageResolutionInput {
  readonly state:RngState;
  readonly damageTypeRegistry?:DamageTypeRegistry;
  readonly packets:readonly DamagePacketInput[];
  readonly currentHitPoints:number;
  readonly maximumHitPoints:number;
  readonly temporaryHitPoints:number;
}
export interface DamageResolutionResult {
  readonly state:RngState;
  readonly packets:readonly DamagePacketResult[];
  readonly totalAfterMitigation:number;
  readonly temporaryHitPointsLost:number;
  readonly hitPointsLost:number;
  readonly currentHitPoints:number;
  readonly temporaryHitPoints:number;
  readonly concentrationSaveDC:number|null;
}
function integer(n:number,name:string,min=0):void { if(!Number.isSafeInteger(n)||n<min) throw new RangeError(name+" must be a safe integer >= "+min); }
function uniqueSources(ids:readonly string[]|undefined,name:string):readonly string[] {
 const values=[...(ids??[])]; if(values.some(x=>typeof x!=="string"||x.length===0||x.length>128)||new Set(values).size!==values.length) throw new TypeError(name+" must contain unique non-empty source IDs"); return values;
}
/** Resolve one multi-type damage event in the specification's canonical order. */
export function resolveDamage(input:DamageResolutionInput):DamageResolutionResult {
 integer(input.maximumHitPoints,"maximumHitPoints",1); integer(input.currentHitPoints,"currentHitPoints"); integer(input.temporaryHitPoints,"temporaryHitPoints");
 if(input.currentHitPoints>input.maximumHitPoints) throw new RangeError("currentHitPoints cannot exceed maximumHitPoints");
 if(!Array.isArray(input.packets)||input.packets.length===0) throw new TypeError("At least one damage packet is required");
 const extra=input.damageTypeRegistry?.additionalTypes??[];
 if(extra.length>0&&(!input.damageTypeRegistry?.rulesetVersion||!input.damageTypeRegistry.rulesetVersion.trim()))throw new TypeError("Custom damage types require a versioned ruleset registry");
 const knownTypes=new Set<string>([...CORE_DAMAGE_TYPES,...extra]);
 if(extra.some(x=>typeof x!=="string"||!x.trim()||x.length>64)||new Set(extra).size!==extra.length)throw new TypeError("Additional damage types must be unique non-empty identifiers");
 let state=input.state, total=0;
 const packets:DamagePacketResult[]=[];
 for(const packet of input.packets) {
  if(typeof packet.damageType!=="string"||!knownTypes.has(packet.damageType)) throw new TypeError("damageType is not present in the active ruleset registry: "+String(packet.damageType));
  if(typeof packet.sourceId!=="string"||!packet.sourceId.trim()) throw new TypeError("sourceId must be non-empty");
  integer(packet.fixedModifier??0,"fixedModifier");
  if(!Array.isArray(packet.dice)||packet.dice.length===0) throw new TypeError("Each damage packet requires at least one die expression");
  let diceTotal=0; const faces:number[]=[];
  for(const die of packet.dice) {
   integer(die.count,"die.count",1); integer(die.sides,"die.sides",2);
   if(die.count>100||die.sides>1000) throw new RangeError("Damage dice expression exceeds safety limits");
   const count=die.count*(packet.critical?2:1);
   for(let i=0;i<count;i++){const r=rollDie(state,die.sides);state=r.state;faces.push(r.value);diceTotal+=r.value;}
  }
  const fixed=packet.fixedModifier??0, raw=diceTotal+fixed;
  if(!Number.isSafeInteger(raw)) throw new RangeError("raw damage exceeds safe integer range");
  const defense=packet.defense??{};
  const resist=uniqueSources(defense.resistanceSourceIds,"resistanceSourceIds");
  const vuln=uniqueSources(defense.vulnerabilitySourceIds,"vulnerabilitySourceIds");
  const immune=defense.immune??false;
  let after=immune?0:raw;
  const resistanceApplied=!immune&&resist.length>0&&vuln.length===0;
  const vulnerabilityApplied=!immune&&vuln.length>0&&resist.length===0;
  if(resistanceApplied) after=Math.floor(after/2);
  else if(vulnerabilityApplied) after=after*2;
  if(!Number.isSafeInteger(after)) throw new RangeError("multiplied damage exceeds safe integer range");
  const reductions=[...(defense.reductions??[])].sort((a,b)=>a.priority-b.priority||a.sourceId.localeCompare(b.sourceId));
  const applied:{sourceId:string;amountApplied:number;priority:number}[]=[];
  const seen=new Set<string>();
  for(const reduction of reductions) {
   if(!reduction.sourceId||seen.has(reduction.sourceId)) throw new TypeError("damage reduction source IDs must be unique and non-empty");
   seen.add(reduction.sourceId); integer(reduction.amount,"reduction.amount"); integer(reduction.priority,"reduction.priority");
   const amountApplied=Math.min(after,reduction.amount); after-=amountApplied;
   applied.push(Object.freeze({sourceId:reduction.sourceId,amountApplied,priority:reduction.priority}));
  }
  total+=after; if(!Number.isSafeInteger(total)) throw new RangeError("total damage exceeds safe integer range");
  packets.push(Object.freeze({damageType:packet.damageType,sourceId:packet.sourceId,critical:packet.critical??false,resistanceSourceIds:Object.freeze(resist),vulnerabilitySourceIds:Object.freeze(vuln),diceFaces:Object.freeze(faces),rolledDiceTotal:diceTotal,fixedModifier:fixed,rawDamage:raw,immune,resistanceApplied,vulnerabilityApplied,afterMultiplier:immune?0:(raw===0?0:(resistanceApplied?Math.floor(raw/2):vulnerabilityApplied?raw*2:raw)),reductions:Object.freeze(applied),amountAfterMitigation:after}));
 }
 const temporaryHitPointsLost=Math.min(input.temporaryHitPoints,total);
 const preTempHpDamage=total;
 const hitPointsLost=Math.min(input.currentHitPoints,total-temporaryHitPointsLost);
 return Object.freeze({state,packets:Object.freeze(packets),totalAfterMitigation:total,temporaryHitPointsLost,hitPointsLost,currentHitPoints:input.currentHitPoints-hitPointsLost,temporaryHitPoints:input.temporaryHitPoints-temporaryHitPointsLost,concentrationSaveDC:preTempHpDamage>0?Math.max(10,Math.floor(preTempHpDamage/2)):null});
}
export interface HealingResult { readonly requested:number; readonly hitPointsGained:number; readonly currentHitPoints:number; }
export function resolveHealing(currentHitPoints:number,maximumHitPoints:number,requested:number):HealingResult {
 integer(currentHitPoints,"currentHitPoints");integer(maximumHitPoints,"maximumHitPoints",1);integer(requested,"requested");
 if(currentHitPoints>maximumHitPoints)throw new RangeError("currentHitPoints cannot exceed maximumHitPoints");
 const gained=Math.min(requested,maximumHitPoints-currentHitPoints);
 return Object.freeze({requested,hitPointsGained:gained,currentHitPoints:currentHitPoints+gained});
}
export function resolveTemporaryHitPoints(current:number,granted:number):number {
 integer(current,"current");integer(granted,"granted");return Math.max(current,granted);
}

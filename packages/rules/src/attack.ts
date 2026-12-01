import { rollD20, abilityModifier, type RollStateSources, type SituationalModifier } from "./d20";
import type { RngState } from "./rng";

export interface AttackRollInput extends RollStateSources {
  readonly state: RngState;
  readonly abilityScore: number;
  readonly targetAC: number;
  readonly proficiencyBonus?: number;
  readonly proficient?: boolean;
  readonly situationalModifiers?: readonly SituationalModifier[];
}
export interface AttackRollResult {
  readonly roll: ReturnType<typeof rollD20>;
  readonly abilityScore: number;
  readonly abilityModifier: number;
  readonly proficiencyApplied: number;
  readonly situationalModifierTotal: number;
  readonly situationalModifiers: readonly SituationalModifier[];
  readonly attackModifier: number;
  readonly attackTotal: number;
  readonly targetAC: number;
  readonly naturalFace: number;
  readonly hit: boolean;
  readonly critical: boolean;
}
export interface AttackPreviewInput extends RollStateSources {
  readonly attackModifier: number;
  readonly targetAC: number;
}
export interface AttackProbability {
  readonly numerator: number;
  readonly denominator: number;
  readonly probability: number;
}
export interface AttackPreviewResult {
  readonly mode: "normal" | "advantage" | "disadvantage";
  readonly hit: AttackProbability;
  readonly miss: AttackProbability;
  readonly critical: AttackProbability;
  readonly nonCriticalHit: AttackProbability;
  readonly naturalOneMiss: AttackProbability;
}
function safeInt(value:number,name:string,min=Number.MIN_SAFE_INTEGER):void {
  if(!Number.isSafeInteger(value)||value<min) throw new RangeError(name+" must be a safe integer >= "+min);
}
function validateModifiers(entries:readonly SituationalModifier[]|undefined):{entries:readonly SituationalModifier[];total:number} {
  const copy=[...(entries??[])], ids=new Set<string>();
  let total=0;
  for(const entry of copy) {
    if(!entry||typeof entry.sourceId!=="string"||entry.sourceId.length===0||entry.sourceId.length>128) throw new TypeError("situational modifier sourceId must be non-empty");
    if(ids.has(entry.sourceId)) throw new TypeError("situational modifier source IDs must be unique");
    ids.add(entry.sourceId); safeInt(entry.amount,"situational modifier"); total+=entry.amount;
    if(!Number.isSafeInteger(total)) throw new RangeError("situational modifier total exceeds safe integer range");
  }
  return {entries:Object.freeze(copy.map(e=>Object.freeze({...e}))),total};
}
export function resolveAttackRoll(input:AttackRollInput):AttackRollResult {
  safeInt(input.targetAC,"targetAC",0);
  const ability=abilityModifier(input.abilityScore);
  const proficient=input.proficient??false;
  const proficiencyBonus=input.proficiencyBonus??0;
  safeInt(proficiencyBonus,"proficiencyBonus",0);
  const proficiencyApplied=proficient?proficiencyBonus:0;
  const situational=validateModifiers(input.situationalModifiers);
  const attackModifier=ability+proficiencyApplied+situational.total;
  safeInt(attackModifier,"attackModifier");
  const roll=rollD20(input.state,input);
  const naturalFace=roll.keptFace;
  const attackTotal=naturalFace+attackModifier;
  safeInt(attackTotal,"attackTotal");
  const critical=naturalFace===20;
  const hit=critical||(naturalFace!==1&&attackTotal>=input.targetAC);
  return Object.freeze({
    roll,abilityScore:input.abilityScore,abilityModifier:ability,proficiencyApplied,
    situationalModifierTotal:situational.total,situationalModifiers:situational.entries,
    attackModifier,attackTotal,targetAC:input.targetAC,naturalFace,hit,critical
  });
}
function modeOf(input:RollStateSources):"normal"|"advantage"|"disadvantage" {
  const adv=input.advantageSourceIds??[], dis=input.disadvantageSourceIds??[];
  for(const [values,name] of [[adv,"advantageSourceIds"],[dis,"disadvantageSourceIds"]] as const) {
    if(!Array.isArray(values)||values.some(v=>typeof v!=="string"||v.length===0||v.length>128)||new Set(values).size!==values.length) throw new TypeError(name+" must contain unique non-empty source IDs");
  }
  return adv.length&&dis.length?"normal":adv.length?"advantage":dis.length?"disadvantage":"normal";
}
export function previewAttack(input:AttackPreviewInput):AttackPreviewResult {
  safeInt(input.attackModifier,"attackModifier"); safeInt(input.targetAC,"targetAC",0);
  const mode=modeOf(input);
  let hit=0,critical=0,naturalOneMiss=0;
  const outcomes:number[][]=mode==="normal"?Array.from({length:20},(_,i)=>[i+1]):Array.from({length:20},(_,i)=>Array.from({length:20},(_,j)=>[i+1,j+1]).flat());
  for(const faces of outcomes) {
    const natural=mode==="advantage"?Math.max(...faces):mode==="disadvantage"?Math.min(...faces):faces[0]!;
    const isCritical=natural===20;
    const isHit=isCritical||(natural!==1&&natural+input.attackModifier>=input.targetAC);
    if(isHit) hit++;
    if(isCritical) critical++;
    if(natural===1&&!isCritical) naturalOneMiss++;
  }
  const denominator=outcomes.length;
  const probability=(numerator:number):AttackProbability=>Object.freeze({numerator,denominator,probability:numerator/denominator});
  return Object.freeze({
    mode,hit:probability(hit),miss:probability(denominator-hit),critical:probability(critical),
    nonCriticalHit:probability(hit-critical),naturalOneMiss:probability(naturalOneMiss)
  });
}

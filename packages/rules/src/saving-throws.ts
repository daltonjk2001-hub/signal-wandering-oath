import { abilityModifier, rollD20, type RollStateSources, type SituationalModifier } from "./d20";
import type { RngState } from "./rng";

export interface SavingThrowInput extends RollStateSources {
 readonly state:RngState; readonly abilityScore:number; readonly dc:number;
 readonly proficient?:boolean; readonly proficiencyBonus?:number;
 readonly situationalModifiers?:readonly SituationalModifier[];
}
export interface SavingThrowResult {
 readonly roll:ReturnType<typeof rollD20>; readonly abilityScore:number; readonly abilityModifier:number;
 readonly proficiencyApplied:number; readonly situationalModifierTotal:number;
 readonly situationalModifiers:readonly SituationalModifier[]; readonly total:number; readonly dc:number;
 readonly margin:number; readonly success:boolean;
}
export function resolveSavingThrow(input:SavingThrowInput):SavingThrowResult {
 if(!Number.isSafeInteger(input.dc)||input.dc<0) throw new RangeError("dc must be a non-negative safe integer");
 const modifier=abilityModifier(input.abilityScore), bonus=input.proficiencyBonus??0;
 if(!Number.isSafeInteger(bonus)||bonus<0) throw new RangeError("proficiencyBonus must be a non-negative safe integer");
 const proficiencyApplied=input.proficient?bonus:0;
 const entries=[...(input.situationalModifiers??[])], ids=new Set<string>(); let situationalModifierTotal=0;
 for(const entry of entries){
  if(!entry||typeof entry.sourceId!=="string"||!entry.sourceId||entry.sourceId.length>128||ids.has(entry.sourceId)) throw new TypeError("situational modifier source IDs must be unique and non-empty");
  ids.add(entry.sourceId); if(!Number.isSafeInteger(entry.amount)) throw new RangeError("situational modifier must be a safe integer");
  situationalModifierTotal+=entry.amount;if(!Number.isSafeInteger(situationalModifierTotal))throw new RangeError("situational modifier total exceeds safe integer range");
 }
 const total=modifier+proficiencyApplied+situationalModifierTotal;
 if(!Number.isSafeInteger(total))throw new RangeError("saving throw modifier exceeds safe integer range");
 const roll=rollD20(input.state,input), saveTotal=roll.keptFace+total;
 if(!Number.isSafeInteger(saveTotal))throw new RangeError("saving throw total exceeds safe integer range");
 return Object.freeze({roll,abilityScore:input.abilityScore,abilityModifier:modifier,proficiencyApplied,situationalModifierTotal,situationalModifiers:Object.freeze(entries.map(e=>Object.freeze({...e}))),total:saveTotal,dc:input.dc,margin:saveTotal-input.dc,success:saveTotal>=input.dc});
}
/** Spell/save DC from the founding specification. */
export function calculateSaveDC(castingAbilityScore:number,proficiencyBonus:number,explicitBonuses=0):number {
 const ability=abilityModifier(castingAbilityScore);
 for(const [v,n] of [[proficiencyBonus,"proficiencyBonus"],[explicitBonuses,"explicitBonuses"]] as const) if(!Number.isSafeInteger(v)||v<0) throw new RangeError(n+" must be a non-negative safe integer");
 const dc=8+ability+proficiencyBonus+explicitBonuses;
 if(!Number.isSafeInteger(dc)||dc<0)throw new RangeError("calculated save DC is invalid");
 return dc;
}

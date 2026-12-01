import { rollDie, type RngState } from "./rng";
export type RollOutcomeProfile = "binary" | "threeTier" | "fiveTier";
export interface RollStateSources { readonly advantageSourceIds?: readonly string[]; readonly disadvantageSourceIds?: readonly string[]; }
export interface D20RollResult {
  readonly state: RngState; readonly streamIndexStart: number; readonly streamIndexEnd: number;
  readonly rawFaces: readonly number[]; readonly keptFace: number; readonly keptIndex: number;
  readonly mode: "normal" | "advantage" | "disadvantage";
  readonly advantageSourceIds: readonly string[]; readonly disadvantageSourceIds: readonly string[];
}
export interface SituationalModifier { readonly sourceId: string; readonly amount: number; }
export interface AbilityCheckInput extends RollStateSources {
  readonly state: RngState; readonly abilityScore: number; readonly dc: number;
  readonly proficiencyBonus?: number; readonly proficient?: boolean; readonly expertise?: boolean;
  readonly situationalModifiers?: readonly SituationalModifier[];
  readonly outcomeProfile?: RollOutcomeProfile;
  /** Absolute cap for the combined situational modifiers. Defaults to the specification's recommended 5. */
  readonly situationalModifierCap?: number;
}
export interface AbilityCheckResult {
  readonly roll: D20RollResult; readonly abilityScore: number; readonly abilityModifier: number;
  readonly proficiencyApplied: number; readonly situationalModifierTotal: number;
  readonly situationalModifiers: readonly SituationalModifier[]; readonly total: number;
  readonly dc: number; readonly margin: number; readonly outcome: "success" | "strong-success" | "exceptional-success" | "failure" | "limited-failure" | "severe-failure";
}
function safeInt(n:number,name:string,min=Number.MIN_SAFE_INTEGER):void { if(!Number.isSafeInteger(n)||n<min) throw new RangeError(name+" must be a safe integer >= "+min); }
function sources(values:readonly string[]|undefined,name:string):readonly string[]{const result=[...(values??[])];if(result.some(v=>typeof v!=="string"||v.length===0||v.length>128))throw new TypeError(name+" must contain non-empty source IDs");if(new Set(result).size!==result.length)throw new TypeError(name+" cannot contain duplicate source IDs");return Object.freeze(result);}
export function rollD20(state:RngState,sourceState:RollStateSources={}):D20RollResult {
  const advantage=sources(sourceState.advantageSourceIds,"advantageSourceIds"), disadvantage=sources(sourceState.disadvantageSourceIds,"disadvantageSourceIds");
  const mode=advantage.length&&disadvantage.length?"normal":advantage.length?"advantage":disadvantage.length?"disadvantage":"normal";
  const first=rollDie(state,20); let current=first.state,faces=[first.value];
  if(mode!=="normal"){const second=rollDie(current,20);current=second.state;faces.push(second.value);}
  const keptIndex=mode==="advantage"?(faces[1]!>faces[0]!?1:0):mode==="disadvantage"?(faces[1]!<faces[0]!?1:0):0;
  return Object.freeze({state:current,streamIndexStart:first.streamIndexStart,streamIndexEnd:current.drawIndex,rawFaces:Object.freeze(faces),keptFace:faces[keptIndex]!,keptIndex,mode,advantageSourceIds:advantage,disadvantageSourceIds:disadvantage});
}
export function abilityModifier(score:number):number { safeInt(score,"abilityScore",1);if(score>30)throw new RangeError("abilityScore cannot exceed 30 in the base profile");return Math.floor((score-10)/2); }
export function resolveAbilityCheck(input:AbilityCheckInput):AbilityCheckResult {
  safeInt(input.dc,"dc",0);
  const mod=abilityModifier(input.abilityScore), proficient=input.proficient??false, expertise=input.expertise??false;
  if(expertise&&!proficient)throw new TypeError("expertise requires proficiency");
  const bonus=input.proficiencyBonus??0;safeInt(bonus,"proficiencyBonus",0);
  const proficiencyApplied=proficient?bonus*(expertise?2:1):0;
  if(!Number.isSafeInteger(proficiencyApplied))throw new RangeError("proficiency contribution exceeds safe integer range");
  const entries=[...(input.situationalModifiers??[])];
  for(const entry of entries){if(!entry.sourceId||entry.sourceId.length>128)throw new TypeError("situational modifier sourceId must be non-empty");safeInt(entry.amount,"situational modifier");}
  const situationalModifierTotal=entries.reduce((sum,e)=>sum+e.amount,0);
  if(!Number.isSafeInteger(situationalModifierTotal))throw new RangeError("situational modifier total exceeds safe integer range");
  const cap=input.situationalModifierCap??5;safeInt(cap,"situationalModifierCap",0);
  if(Math.abs(situationalModifierTotal)>cap)throw new RangeError("combined situational modifiers exceed configured cap");
  const roll=rollD20(input.state,input),total=roll.keptFace+mod+proficiencyApplied+situationalModifierTotal,margin=total-input.dc;
  const profile=input.outcomeProfile??"threeTier";
  let outcome:AbilityCheckResult["outcome"];
  if(profile==="binary")outcome=margin>=0?"success":"failure";
  else if(profile==="threeTier")outcome=margin>=5?"strong-success":margin>=0?"success":margin<=-5?"severe-failure":"failure";
  else if(profile==="fiveTier")outcome=margin>=10?"exceptional-success":margin>=5?"strong-success":margin>=0?"success":margin<=-5?"severe-failure":"limited-failure";
  else throw new TypeError("Unsupported outcome profile");
  return Object.freeze({roll,abilityScore:input.abilityScore,abilityModifier:mod,proficiencyApplied,situationalModifierTotal,situationalModifiers:Object.freeze(entries.map(e=>Object.freeze({...e}))),total,dc:input.dc,margin,outcome});
}

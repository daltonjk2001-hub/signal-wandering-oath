export type ConditionLifecycle="applied"|"active"|"suppressed"|"expired"|"removed";
export type ConditionStackPolicy="refresh"|"replace"|"max"|"add"|"uniqueBySource"|"suppress";
export type ConditionDuration=
 | {readonly kind:"turns";readonly remaining:number;readonly tickAt:"startOfTargetTurn"|"endOfTargetTurn"}
 | {readonly kind:"rounds";readonly remaining:number;readonly tickAt:"endOfRound"}
 | {readonly kind:"scene";readonly sceneId:string}
 | {readonly kind:"rest";readonly restType:"short"|"long"|"any"}
 | {readonly kind:"concentration";readonly concentrationId:string}
 | {readonly kind:"permanent"};
export interface ConditionInstance {
 readonly id:string;readonly conditionId:string;readonly targetId:string;readonly sourceId:string;
 readonly sourceAbilityId?:string;readonly appliedAtSeq:number;readonly appliedAtRound?:number;readonly appliedAtTurnId?:string;
 readonly lifecycle:ConditionLifecycle;readonly duration:ConditionDuration;readonly stackingGroup:string;
 readonly stackPolicy:ConditionStackPolicy;readonly suppressedBy:readonly string[];readonly tags:readonly string[];
 readonly metadata:Readonly<Record<string,string|number|boolean>>;readonly sourceHistory?:readonly string[];
}
export interface ConditionDefinition {
 readonly conditionId:string;readonly stackingGroup:string;readonly stackPolicy:ConditionStackPolicy;
 readonly pauseWhenSuppressed?:boolean;readonly allowAdditiveMagnitude?:boolean;
 readonly conflictsWithConditionIds?:readonly string[];readonly magnitudeMetadataKey?:string;
}
function validId(v:string,n:string):void{if(typeof v!=="string"||!v.trim()||v.length>128)throw new TypeError(n+" must be a non-empty identifier");}
function validDuration(d:ConditionDuration):void{
 if(d.kind==="turns"||d.kind==="rounds"){if(!Number.isSafeInteger(d.remaining)||d.remaining<1)throw new RangeError("condition duration remaining must be a positive integer");}
 else if(d.kind==="scene")validId(d.sceneId,"sceneId");
 else if(d.kind==="concentration")validId(d.concentrationId,"concentrationId");
 else if(d.kind==="rest"&&!["short","long","any"].includes(d.restType))throw new TypeError("invalid rest duration");
}
function magnitude(c:ConditionInstance,key:string):number{const v=c.metadata[key];return typeof v==="number"&&Number.isFinite(v)?v:0;}
function durationAtLeast(a:ConditionDuration,b:ConditionDuration):ConditionDuration{
 if(a.kind===b.kind&&(a.kind==="turns"||a.kind==="rounds")&&(b.kind==="turns"||b.kind==="rounds")&&a.tickAt===b.tickAt)return a.remaining>=b.remaining?a:b;
 return b;
}
function freezeCondition(c:ConditionInstance):ConditionInstance{return Object.freeze({...c,duration:Object.freeze({...c.duration}),suppressedBy:Object.freeze([...c.suppressedBy]),tags:Object.freeze([...c.tags]),metadata:Object.freeze({...c.metadata}),...(c.sourceHistory?{sourceHistory:Object.freeze([...c.sourceHistory])}:{})});}
/** Apply and immediately evaluate a condition; "applied" is not persisted as a long-lived state. */
export function applyCondition(existing:readonly ConditionInstance[],incoming:ConditionInstance,definition:ConditionDefinition,activeSuppressorIds:readonly string[]=[]):readonly ConditionInstance[]{
 validId(incoming.id,"condition id");validId(incoming.conditionId,"conditionId");validId(incoming.targetId,"targetId");validId(incoming.sourceId,"sourceId");validId(incoming.stackingGroup,"stackingGroup");validDuration(incoming.duration);
 if(incoming.conditionId!==definition.conditionId||incoming.stackingGroup!==definition.stackingGroup||incoming.stackPolicy!==definition.stackPolicy)throw new TypeError("condition instance must match its definition");
 if(existing.some(c=>c.id===incoming.id))throw new Error("condition instance ID already exists");
 const same=existing.filter(c=>c.targetId===incoming.targetId&&c.stackingGroup===incoming.stackingGroup&&["active","suppressed"].includes(c.lifecycle));
 const conflicts=new Set(definition.conflictsWithConditionIds??[]);
 const suppressors=[...new Set([...incoming.suppressedBy,...activeSuppressorIds])];
 const conflictSources=same.filter(c=>conflicts.has(c.conditionId)).map(c=>c.id);
 const shouldSuppress=suppressors.length>0||(definition.stackPolicy==="suppress"&&conflictSources.length>0);
 const created=freezeCondition({...incoming,lifecycle:shouldSuppress?"suppressed":"active",suppressedBy:shouldSuppress?[...suppressors,...conflictSources]:[],sourceHistory:[...new Set([...(incoming.sourceHistory??[]),incoming.sourceId])]});
 if(definition.stackPolicy==="add"&&!definition.allowAdditiveMagnitude)throw new Error("add stacking requires explicit additive-magnitude permission");
 if(definition.stackPolicy==="replace"){
  const removed=existing.map(c=>same.some(s=>s.id===c.id)?freezeCondition({...c,lifecycle:"removed"}):c);
  return Object.freeze([...removed,created]);
 }
 if(definition.stackPolicy==="refresh"){
  const prior=same.find(c=>c.conditionId===incoming.conditionId);
  if(!prior)return Object.freeze([...existing,created]);
  return Object.freeze(existing.map(c=>c.id===prior.id?freezeCondition({...c,duration:durationAtLeast(c.duration,incoming.duration),sourceHistory:[...new Set([...(c.sourceHistory??[c.sourceId]),incoming.sourceId])] }):c));
 }
 if(definition.stackPolicy==="uniqueBySource"){
  const prior=same.find(c=>c.conditionId===incoming.conditionId&&c.sourceId===incoming.sourceId);
  if(prior)return Object.freeze(existing.map(c=>c.id===prior.id?freezeCondition({...c,duration:durationAtLeast(c.duration,incoming.duration)}):c));
  return Object.freeze([...existing,created]);
 }
 if(definition.stackPolicy==="max"){
  const prior=same.find(c=>c.conditionId===incoming.conditionId);
  if(!prior)return Object.freeze([...existing,created]);
  const key=definition.magnitudeMetadataKey??"magnitude";
  if(magnitude(created,key)<=magnitude(prior,key))return Object.freeze(existing.map(c=>c.id===prior.id?freezeCondition({...c,sourceHistory:[...new Set([...(c.sourceHistory??[c.sourceId]),incoming.sourceId])] }):c));
  return Object.freeze(existing.map(c=>c.id===prior.id?freezeCondition({...created,id:prior.id,sourceHistory:[...new Set([...(prior.sourceHistory??[prior.sourceId]),incoming.sourceId])] }):c));
 }
 if(definition.stackPolicy==="suppress")return Object.freeze([...existing,created]);
 return Object.freeze([...existing,created]);
}
export function addConditionSuppressor(conditions:readonly ConditionInstance[],conditionId:string,suppressorId:string):readonly ConditionInstance[]{
 validId(suppressorId,"suppressorId");let found=false;
 const next=conditions.map(c=>{if(c.id!==conditionId)return c;if(c.lifecycle!=="active"&&c.lifecycle!=="suppressed")throw new Error("Only active conditions can be suppressed");found=true;return freezeCondition({...c,lifecycle:"suppressed",suppressedBy:[...new Set([...c.suppressedBy,suppressorId])]});});
 if(!found)throw new Error("Condition instance not found");return Object.freeze(next);
}
export function removeConditionSuppressor(conditions:readonly ConditionInstance[],suppressorId:string):readonly ConditionInstance[]{
 return Object.freeze(conditions.map(c=>{if(c.lifecycle!=="suppressed"||!c.suppressedBy.includes(suppressorId))return c;const remaining=c.suppressedBy.filter(x=>x!==suppressorId);return freezeCondition({...c,suppressedBy:remaining,lifecycle:remaining.length===0?"active":"suppressed"});}));
}
export function removeCondition(conditions:readonly ConditionInstance[],conditionId:string):readonly ConditionInstance[]{
 let found=false;const next=conditions.map(c=>{if(c.id!==conditionId)return c;if(c.lifecycle==="expired"||c.lifecycle==="removed")throw new Error("Condition is already terminal");found=true;return freezeCondition({...c,lifecycle:"removed"});});
 if(!found)throw new Error("Condition instance not found");return Object.freeze(next);
}
export type ConditionClockTick=
 | {readonly kind:"turn";readonly targetId:string;readonly boundary:"startOfTargetTurn"|"endOfTargetTurn"}
 | {readonly kind:"round"}
 | {readonly kind:"scene";readonly sceneId:string}
 | {readonly kind:"rest";readonly restType:"short"|"long"}
 | {readonly kind:"concentration";readonly concentrationId:string};
export function tickConditions(conditions:readonly ConditionInstance[],tick:ConditionClockTick,definitions:Readonly<Record<string,ConditionDefinition>>):readonly ConditionInstance[]{
 return Object.freeze(conditions.map(c=>{
  if(c.lifecycle!=="active"&&c.lifecycle!=="suppressed")return c;
  const def=definitions[c.conditionId];const pause=c.lifecycle==="suppressed"&&def?.pauseWhenSuppressed===true;
  if(pause)return c;
  const d=c.duration;let next:ConditionDuration|undefined;
  if(tick.kind==="turn"&&d.kind==="turns"&&c.targetId===tick.targetId&&d.tickAt===tick.boundary)next={...d,remaining:d.remaining-1};
  else if(tick.kind==="round"&&d.kind==="rounds"&&d.tickAt==="endOfRound")next={...d,remaining:d.remaining-1};
  else if(tick.kind==="scene"&&d.kind==="scene"&&d.sceneId===tick.sceneId)return freezeCondition({...c,lifecycle:"expired"});
  else if(tick.kind==="rest"&&d.kind==="rest"&&(d.restType==="any"||d.restType===tick.restType))return freezeCondition({...c,lifecycle:"expired"});
  else if(tick.kind==="concentration"&&d.kind==="concentration"&&d.concentrationId===tick.concentrationId)return freezeCondition({...c,lifecycle:"expired"});
  if(next&&(next.kind==="turns"||next.kind==="rounds")&&next.remaining<=0)return freezeCondition({...c,lifecycle:"expired",duration:next});
  return next?freezeCondition({...c,duration:next}):c;
 }));
}

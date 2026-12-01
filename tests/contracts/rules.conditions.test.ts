import { test } from "node:test";
import * as assert from "node:assert/strict";
import { applyCondition,addConditionSuppressor,removeConditionSuppressor,removeCondition,tickConditions } from "../../packages/rules/src";
import type {ConditionInstance,ConditionDefinition} from "../../packages/rules/src";
const def:ConditionDefinition={conditionId:"poisoned",stackingGroup:"poison",stackPolicy:"refresh"};
const make=(id:string,remaining=2):ConditionInstance=>({id,conditionId:"poisoned",targetId:"pc",sourceId:"goblin",appliedAtSeq:1,lifecycle:"applied",duration:{kind:"turns",remaining,tickAt:"startOfTargetTurn"},stackingGroup:"poison",stackPolicy:"refresh",suppressedBy:[],tags:[],metadata:{}});
test("condition application immediately transitions from applied to active",()=>{
 const result=applyCondition([],make("c1"),def);assert.equal(result[0]!.lifecycle,"active");assert.equal(result[0]!.lifecycle==="applied",false);
});
test("refresh stacking keeps one instance and refreshes to longer duration",()=>{
 const first=applyCondition([],make("c1",2),def);const second=applyCondition(first,make("c2",4),def);
 assert.equal(second.length,1);assert.equal(second[0]!.id,"c1");assert.equal((second[0]!.duration as {remaining:number}).remaining,4);
});
test("suppression preserves provenance and reactivates after the final suppressor is removed",()=>{
 const suppressed=applyCondition([],make("c1"),def,["immunity"]);
 assert.equal(suppressed[0]!.lifecycle,"suppressed");
 const multi=addConditionSuppressor(suppressed,"c1","ward");
 const one=removeConditionSuppressor(multi,"immunity");assert.equal(one[0]!.lifecycle,"suppressed");
 const active=removeConditionSuppressor(one,"ward");assert.equal(active[0]!.lifecycle,"active");
});
test("turn and round clocks expire at the exact configured boundary",()=>{
 const turnDef:ConditionDefinition={...def};
 let conditions=applyCondition([],make("turn",1),turnDef);
 conditions=tickConditions(conditions,{kind:"turn",targetId:"pc",boundary:"endOfTargetTurn"},{poisoned:turnDef});
 assert.equal(conditions[0]!.lifecycle,"active");
 conditions=tickConditions(conditions,{kind:"turn",targetId:"pc",boundary:"startOfTargetTurn"},{poisoned:turnDef});
 assert.equal(conditions[0]!.lifecycle,"expired");
});
test("duration clocks continue while suppressed by default and pause only when explicitly configured",()=>{
 const pausedDef:ConditionDefinition={...def,pauseWhenSuppressed:true};
 let a=applyCondition([],make("a",1),def,["ward"]);a=tickConditions(a,{kind:"turn",targetId:"pc",boundary:"startOfTargetTurn"},{poisoned:def});
 assert.equal(a[0]!.lifecycle,"expired");
 let b=applyCondition([],make("b",1),pausedDef,["ward"]);b=tickConditions(b,{kind:"turn",targetId:"pc",boundary:"startOfTargetTurn"},{poisoned:pausedDef});
 assert.equal(b[0]!.lifecycle,"suppressed");
});
test("scene, rest and concentration clocks expire only on matching boundaries",()=>{
 const scene=make("scene");const sc={...scene,duration:{kind:"scene" as const,sceneId:"s1"}};
 let a=applyCondition([],{...sc,id:"s"},def);
 a=tickConditions(a,{kind:"scene",sceneId:"s2"},{poisoned:def});assert.equal(a[0]!.lifecycle,"active");
 a=tickConditions(a,{kind:"scene",sceneId:"s1"},{poisoned:def});assert.equal(a[0]!.lifecycle,"expired");
 const rest={...make("rest"),id:"r",duration:{kind:"rest" as const,restType:"long" as const}};
 let b=applyCondition([] ,rest,def);b=tickConditions(b,{kind:"rest",restType:"short"},{poisoned:def});assert.equal(b[0]!.lifecycle,"active");
 b=tickConditions(b,{kind:"rest",restType:"long"},{poisoned:def});assert.equal(b[0]!.lifecycle,"expired");
 const concentration={...make("conc"),id:"k",duration:{kind:"concentration" as const,concentrationId:"conc-1"}};
 let c=applyCondition([],concentration,def);c=tickConditions(c,{kind:"concentration",concentrationId:"conc-1"},{poisoned:def});assert.equal(c[0]!.lifecycle,"expired");
});
test("replace and max policies preserve history; additive stacking requires explicit permission",()=>{
 const replaceDef:ConditionDefinition={conditionId:"restrained",stackingGroup:"control",stackPolicy:"replace"};
 const old={...make("old"),conditionId:"restrained",stackingGroup:"control",stackPolicy:"replace" as const,lifecycle:"active" as const};
 const newer={...old,id:"new",sourceId:"mage"};
 const replaced=applyCondition([old],newer,replaceDef);assert.equal(replaced[0]!.lifecycle,"removed");assert.equal(replaced[1]!.lifecycle,"active");
 const maxDef:ConditionDefinition={conditionId:"weakness",stackingGroup:"weak",stackPolicy:"max"};
 const weak={...make("w"),conditionId:"weakness",stackingGroup:"weak",stackPolicy:"max" as const,metadata:{magnitude:1}};
 const strong={...weak,id:"s",sourceId:"mage",metadata:{magnitude:2}};
 const maxed=applyCondition([weak],strong,maxDef);assert.equal(maxed.length,1);assert.equal(maxed[0]!.metadata.magnitude,2);
 const addDef:ConditionDefinition={conditionId:"burn",stackingGroup:"burn",stackPolicy:"add"};
 const burn={...make("b"),conditionId:"burn",stackingGroup:"burn",stackPolicy:"add" as const};
 assert.throws(()=>applyCondition([],burn,addDef),/explicit additive/);
});
test("explicit removal is terminal",()=>{
 const active=applyCondition([],make("c"),def);const removed=removeCondition(active,"c");
 assert.equal(removed[0]!.lifecycle,"removed");assert.throws(()=>removeCondition(removed,"c"),/terminal/);
});

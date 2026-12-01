import { test } from "node:test";
import * as assert from "node:assert/strict";
import { createRngState, resolveAttackRoll, previewAttack } from "../../packages/rules/src";
const seed="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const commitment="abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
const initial=()=>createRngState(seed,commitment);
test("attack roll applies ability, proficiency, and explicit situational modifiers",()=>{
 const result=resolveAttackRoll({state:initial(),abilityScore:16,targetAC:12,proficient:true,proficiencyBonus:2,situationalModifiers:[{sourceId:"magic",amount:1}]});
 assert.equal(result.attackModifier,6); assert.equal(result.attackTotal,result.naturalFace+6);
 assert.equal(result.hit,result.naturalFace===20||(result.naturalFace!==1&&result.attackTotal>=12));
});
test("attack advantage and disadvantage use the shared d20 cancellation contract",()=>{
 const adv=resolveAttackRoll({state:initial(),abilityScore:10,targetAC:10,advantageSourceIds:["help"]});
 assert.equal(adv.roll.rawFaces.length,2); assert.equal(adv.naturalFace,Math.max(...adv.roll.rawFaces));
 const cancelled=resolveAttackRoll({state:initial(),abilityScore:10,targetAC:10,advantageSourceIds:["help"],disadvantageSourceIds:["hindrance"]});
 assert.equal(cancelled.roll.rawFaces.length,1); assert.equal(cancelled.roll.mode,"normal");
});
test("natural 20 is a critical hit regardless of AC and natural 1 always misses",()=>{
 let found20=false,found1=false;
 for(let i=1;i<=256;i++){
  const state=createRngState(i.toString(16).padStart(64,"0"),commitment);
  const result=resolveAttackRoll({state,abilityScore:30,targetAC:1000});
  if(result.naturalFace===20){found20=true;assert.equal(result.hit,true);assert.equal(result.critical,true);}
  if(result.naturalFace===1){found1=true;assert.equal(result.hit,false);assert.equal(result.critical,false);}
 }
 assert.ok(found20);assert.ok(found1);
});
test("hit preview is exact, mode-aware, and consumes no RNG",()=>{
 const normal=previewAttack({attackModifier:5,targetAC:15});
 assert.deepEqual(normal.hit,{numerator:11,denominator:20,probability:0.55});
 assert.deepEqual(normal.critical,{numerator:1,denominator:20,probability:0.05});
 const adv=previewAttack({attackModifier:5,targetAC:15,advantageSourceIds:["help"]});
 const dis=previewAttack({attackModifier:5,targetAC:15,disadvantageSourceIds:["hindrance"]});
 assert.ok(adv.hit.probability>normal.hit.probability);assert.ok(dis.hit.probability<normal.hit.probability);
 assert.equal(normal.hit.numerator+normal.miss.numerator,normal.hit.denominator);
 assert.equal(normal.hit.denominator,20);assert.equal(adv.hit.denominator,400);
});
test("attack input rejects invalid AC, scores, duplicate modifiers, and malformed source IDs",()=>{
 assert.throws(()=>resolveAttackRoll({state:initial(),abilityScore:10,targetAC:-1}),/targetAC/);
 assert.throws(()=>resolveAttackRoll({state:initial(),abilityScore:31,targetAC:10}),/abilityScore/);
 assert.throws(()=>resolveAttackRoll({state:initial(),abilityScore:10,targetAC:10,situationalModifiers:[{sourceId:"huge",amount:Number.MAX_SAFE_INTEGER}]}),/attackTotal/);
 assert.throws(()=>resolveAttackRoll({state:initial(),abilityScore:10,targetAC:10,situationalModifiers:[{sourceId:"x",amount:1},{sourceId:"x",amount:2}]}),/unique/);
 assert.throws(()=>previewAttack({attackModifier:0,targetAC:10,advantageSourceIds:[""]}),/unique non-empty/);
});

import { test } from "node:test";
import * as assert from "node:assert/strict";
import { createRngState, resolveSavingThrow, calculateSaveDC } from "../../packages/rules/src";
const state=()=>createRngState("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef","abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789");
test("saving throw combines ability, proficiency, and explicit modifiers",()=>{
 const r=resolveSavingThrow({state:state(),abilityScore:16,dc:15,proficient:true,proficiencyBonus:3,situationalModifiers:[{sourceId:"ward",amount:1}]});
 assert.equal(r.total,r.roll.keptFace+7);assert.equal(r.success,r.total>=15);
});
test("saving throws share advantage/disadvantage cancellation and retain roll provenance",()=>{
 const r=resolveSavingThrow({state:state(),abilityScore:10,dc:10,advantageSourceIds:["bless"],disadvantageSourceIds:["poison"]});
 assert.equal(r.roll.mode,"normal");assert.equal(r.roll.rawFaces.length,1);
});
test("spell save DC follows 8 plus casting modifier and proficiency",()=>{
 assert.equal(calculateSaveDC(16,3),14);assert.equal(calculateSaveDC(20,6,2),21);
});
test("saving throw validation rejects invalid inputs",()=>{
 assert.throws(()=>resolveSavingThrow({state:state(),abilityScore:31,dc:10}),/abilityScore/);
 assert.throws(()=>resolveSavingThrow({state:state(),abilityScore:10,dc:-1}),/dc/);
 assert.throws(()=>calculateSaveDC(10,-1),/proficiencyBonus/);
});

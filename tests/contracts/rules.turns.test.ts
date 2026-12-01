import { test } from "node:test";
import * as assert from "node:assert/strict";
import { startTurn,spendTurnCost,grantDisengageProtection,endTurn } from "../../packages/rules/src";
const budget=()=>startTurn({encounterId:"enc",actorId:"pc",turnId:"t1",round:1,movementSpeed:6,canAct:true,bonusActionPermitted:true});
test("turn start allocates standard action, permitted bonus, movement, free interaction and reaction",()=>{
 const b=budget();assert.equal(b.actionAvailable,true);assert.equal(b.bonusActionAvailable,true);assert.equal(b.movementRemaining,6);assert.equal(b.reactionAvailable,true);
});
test("each action slot and free interaction can be spent only once",()=>{
 let b=spendTurnCost(budget(),"action");assert.equal(b.actionAvailable,false);assert.throws(()=>spendTurnCost(b,"action"),/already spent/);
 b=spendTurnCost(budget(),"bonus");assert.equal(b.bonusActionAvailable,false);assert.throws(()=>spendTurnCost(b,"bonus"),/No bonus action/);
 b=spendTurnCost(budget(),"free-interaction");assert.throws(()=>spendTurnCost(b,"free-interaction"),/already spent/);
});
test("movement is bounded and reaction is single-use",()=>{
 let b=spendTurnCost(budget(),"movement",4);assert.equal(b.movementRemaining,2);assert.throws(()=>spendTurnCost(b,"movement",3),/Insufficient/);
 b=spendTurnCost(b,"reaction");assert.equal(b.reactionAvailable,false);assert.throws(()=>spendTurnCost(b,"reaction"),/already spent/);
});
test("incapacitated actor receives no action budget and Disengage protects until turn end",()=>{
 const incapacitated=startTurn({encounterId:"enc",actorId:"pc",turnId:"t2",round:1,movementSpeed:6,canAct:false,bonusActionPermitted:true});
 assert.equal(incapacitated.actionAvailable,false);assert.equal(incapacitated.movementRemaining,0);
 const disengaged=grantDisengageProtection(budget());assert.equal(disengaged.actionAvailable,false);assert.equal(disengaged.noOpportunityAttacksUntilTurnEnd,true);
 assert.equal(endTurn(disengaged).noOpportunityAttacksUntilTurnEnd,false);
});
test("turn budgets reject invalid costs and post-turn spending",()=>{
 assert.throws(()=>spendTurnCost(budget(),"movement",0),/positive/);
 assert.throws(()=>spendTurnCost(endTurn(budget()),"action"),/not active/);
});

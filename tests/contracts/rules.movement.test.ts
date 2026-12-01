import { test } from "node:test";
import * as assert from "node:assert/strict";
import { planMovement,commitMovement } from "../../packages/rules/src";
import type { ZoneConnection } from "../../packages/rules/src";
const zones=[{id:"a",capacity:4,occupantIds:["pc"]},{id:"b",capacity:4,occupantIds:[]},{id:"c",capacity:1,occupantIds:["other"]}];
const connections:ZoneConnection[]=[{fromZoneId:"a",toZoneId:"b",traversalCost:1},{fromZoneId:"b",toZoneId:"c",traversalCost:2,difficultFooting:true}];
const base={actorId:"pc",fromZoneId:"a",pathZoneIds:["b"],zones,connections,movementAvailable:6,capabilityTags:[],voluntary:true,isEngaged:true,threats:[{entityId:"z",hostile:true,canSee:true,canReach:true,reactionAvailable:true,initiativeOrder:2},{entityId:"x",hostile:true,canSee:true,canReach:true,reactionAvailable:true,initiativeOrder:1}]};
test("movement validates connected path and calculates traversal and difficult-footing costs",()=>{
 const p=planMovement({...base,pathZoneIds:["b","c"],zones:[...zones.slice(0,2),{id:"c",capacity:4,occupantIds:[]}]});
 assert.equal(p.movementCost,5);
});
test("voluntary disengagement creates deterministically ordered opportunity candidates",()=>{
 const p=planMovement({...base,threats:[...base.threats,{entityId:"blind",hostile:true,canSee:false,canReach:true,reactionAvailable:true,initiativeOrder:0}]});
 assert.deepEqual(p.opportunityAttackCandidates,["x","z"]);
 assert.equal(p.requiresInterruptResolution,true);
});
test("forced movement, teleport and Disengage suppress opportunity attacks",()=>{
 for(const flags of [{forced:true},{teleport:true},{disengagedUntilTurnEnd:true}]){
  const p=planMovement({...base,...flags});assert.deepEqual(p.opportunityAttackCandidates,[]);
 }
});
test("movement commits only after all interrupts; incapacitating interrupt cancels atomically",()=>{
 const p=planMovement(base);
 assert.throws(()=>commitMovement(p,6,[]),/exactly match/);
 const cancelled=commitMovement(p,6,[{entityId:"x",incapacitatedMover:false,restrainedMover:false},{entityId:"z",incapacitatedMover:true,restrainedMover:false}]);
 assert.equal(cancelled.moved,false);assert.equal(cancelled.finalZoneId,"a");assert.equal(cancelled.remainingMovement,6);
 const moved=commitMovement(p,6,[{entityId:"x",incapacitatedMover:false,restrainedMover:false},{entityId:"z",incapacitatedMover:false,restrainedMover:false}]);
 assert.equal(moved.finalZoneId,"b");assert.equal(moved.remainingMovement,5);
});
test("movement rejects blocked, disconnected, unaffordable, full and capability-gated paths",()=>{
 assert.throws(()=>planMovement({...base,connections:[]}),/non-connected/);
 assert.throws(()=>planMovement({...base,movementAvailable:0}),/exceeds/);
 assert.throws(()=>planMovement({...base,connections:[{...connections[0]!,blocked:true}]}),/blocked/);
 assert.throws(()=>planMovement({...base,pathZoneIds:["c"],connections:[{fromZoneId:"a",toZoneId:"c",traversalCost:1}]}),/capacity/);
 assert.throws(()=>planMovement({...base,connections:[{...connections[0]!,requiredCapabilityTags:["climb"]}]}),/capability/);
});

import { test } from "node:test";
import * as assert from "node:assert/strict";
import { createRngState, resolveDamage, resolveHealing, resolveTemporaryHitPoints } from "../../packages/rules/src";
const state=()=>createRngState("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef","abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789");
test("damage doubles dice on critical and adds fixed modifier once",()=>{
 const r=resolveDamage({state:state(),currentHitPoints:30,maximumHitPoints:30,temporaryHitPoints:0,packets:[{damageType:"fire",sourceId:"spell",dice:[{count:1,sides:6}],fixedModifier:3,critical:true}]});
 assert.equal(r.packets[0]!.diceFaces.length,2);assert.equal(r.packets[0]!.rawDamage,r.packets[0]!.rolledDiceTotal+3);
});
test("immunity then resistance/vulnerability cancellation and reductions follow canonical order",()=>{
 const r=resolveDamage({state:state(),currentHitPoints:30,maximumHitPoints:30,temporaryHitPoints:0,packets:[
 {damageType:"fire",sourceId:"immune",dice:[{count:1,sides:6}],defense:{immune:true}},
 {damageType:"cold",sourceId:"cancel",dice:[{count:1,sides:6}],defense:{resistanceSourceIds:["r"],vulnerabilitySourceIds:["v"]}},
 {damageType:"force",sourceId:"reduce",dice:[{count:1,sides:6}],defense:{reductions:[{sourceId:"late",amount:2,priority:2},{sourceId:"early",amount:1,priority:1}]}}
 ]});
 assert.equal(r.packets[0]!.amountAfterMitigation,0);assert.equal(r.packets[0]!.immune,true);
 assert.equal(r.packets[1]!.resistanceApplied,false);assert.equal(r.packets[1]!.vulnerabilityApplied,false);
 assert.deepEqual(r.packets[2]!.reductions.map(x=>x.sourceId),["early","late"]);
});
test("temporary HP absorbs first and concentration DC uses pre-temp-HP mitigated damage",()=>{
 const r=resolveDamage({state:state(),currentHitPoints:12,maximumHitPoints:20,temporaryHitPoints:4,packets:[{damageType:"bludgeoning",sourceId:"club",dice:[{count:2,sides:6}]}]});
 assert.equal(r.temporaryHitPointsLost,Math.min(4,r.totalAfterMitigation));
 assert.equal(r.hitPointsLost,Math.min(12,Math.max(0,r.totalAfterMitigation-4)));
 assert.equal(r.concentrationSaveDC,Math.max(10,Math.floor(r.totalAfterMitigation/2)));
});
test("healing caps at maximum HP and temporary HP replaces only when larger",()=>{
 assert.deepEqual(resolveHealing(18,20,9),{requested:9,hitPointsGained:2,currentHitPoints:20});
 assert.equal(resolveTemporaryHitPoints(8,5),8);assert.equal(resolveTemporaryHitPoints(3,7),7);
});
test("damage rejects invalid HP, packet and reduction data",()=>{
 assert.throws(()=>resolveDamage({state:state(),currentHitPoints:21,maximumHitPoints:20,temporaryHitPoints:0,packets:[{damageType:"fire",sourceId:"x",dice:[{count:1,sides:6}]}]}));
 assert.throws(()=>resolveDamage({state:state(),currentHitPoints:10,maximumHitPoints:20,temporaryHitPoints:0,packets:[{damageType:"fire",sourceId:"x",dice:[{count:0,sides:6}]}]}));
 assert.throws(()=>resolveDamage({state:state(),currentHitPoints:10,maximumHitPoints:20,temporaryHitPoints:0,packets:[{damageType:"void",sourceId:"x",dice:[{count:1,sides:6}]}]}));
 assert.throws(()=>resolveDamage({state:state(),damageTypeRegistry:{additionalTypes:["void"]} as never,currentHitPoints:10,maximumHitPoints:20,temporaryHitPoints:0,packets:[{damageType:"void",sourceId:"x",dice:[{count:1,sides:6}]}]}));
});

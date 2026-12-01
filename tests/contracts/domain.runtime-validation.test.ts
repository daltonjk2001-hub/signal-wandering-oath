import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  asAdventureId, asBranchId, asCampaignId, asCharacterProfileId, asEntityId,
  asPlayerId, asRulesProfileId, asWorldId,
  DomainValidationError, parseCampaign, parseCommandEnvelope, parseDomainEvent,
  parseGameEntity, parseWorld, parseAdventure, validateCampaignRelationships,
} from "../../packages/domain/src";

const campaignId=asCampaignId("campaign-runtime");
const worldId=asWorldId("world-runtime");
const adventureId=asAdventureId("adventure-runtime");
const entityId=asEntityId("entity-runtime");
const at="2026-11-30T12:00:00.000Z";
const entity={
  identity:{id:entityId,campaignId,name:"Mira",kind:"character",tags:[],visibility:"party",createdAt:at,updatedAt:at},
  profile:{id:asCharacterProfileId("profile-runtime"),entityId,characterRole:"player-character",playerId:asPlayerId("player-runtime"),data:{level:1},schemaVersion:1},
};
const campaign={
  id:campaignId,name:"Runtime Test",rules:{profileId:asRulesProfileId("rules-2024"),profileVersion:"2024.1",dials:{}},
  contentPacks:[],worldIds:[worldId],adventureIds:[adventureId],entityIds:[entityId],branchIds:[asBranchId("branch-runtime")],
  activeAdventureId:adventureId,createdAt:at,updatedAt:at,schemaVersion:1,
};
const world={id:worldId,campaignId,name:"Northreach",locationIds:[],metadata:{},schemaVersion:1};
const adventure={id:adventureId,campaignId,worldId,name:"The Road",sceneIds:[],status:"active",metadata:{},schemaVersion:1};
const command={
  id:"command-runtime",campaignId,branchId:"branch-runtime",type:"SUBMIT_ACTION",payload:{actorEntityId:entityId},
  issuer:{authority:"player",playerId:"player-runtime"},expectedBranchSequence:0,authorityEpoch:1,
  idempotencyKey:"idem-runtime",createdAt:at,schemaVersion:1,
};
const event={
  id:"event-runtime",campaignId,branchId:"branch-runtime",sequence:1,authorityEpoch:1,commandId:"command-runtime",
  actorPlayerId:"player-runtime",type:"ENTITY_CREATED",payload:{entityId},causedByEventIds:[],configRevision:1,
  rulesetVersion:"2024.1",committedAt:at,schemaVersion:1,
};
const rejects=(fn:()=>unknown, code?:string)=>assert.throws(fn,(error:unknown)=>{
  assert.ok(error instanceof DomainValidationError);
  if(code) assert.equal(error.issues[0]?.code,code);
  return true;
});

test("accepts valid shared entity and enforces matching profile identity",()=>{
  assert.equal(parseGameEntity(entity).identity.id,entityId);
  rejects(()=>parseGameEntity({...entity,profile:{...entity.profile,entityId:asEntityId("other")}}),"REFERENCE_MISMATCH");
});
test("rejects unknown properties and malformed identifiers",()=>{
  rejects(()=>parseCampaign({...campaign,unexpected:true}),"UNKNOWN_PROPERTY");
  rejects(()=>parseWorld({...world,id:"bad id"}),"INVALID_ID");
});
test("rejects unsafe JSON values and non-positive schema versions",()=>{
  rejects(()=>parseCampaign({...campaign,rules:{...campaign.rules,dials:{bad:Number.NaN}}}));
  rejects(()=>parseCampaign({...campaign,schemaVersion:0}));
});
test("validates command envelope authority and bounded sequence fields",()=>{
  assert.equal(parseCommandEnvelope(command).issuer.authority,"player");
  rejects(()=>parseCommandEnvelope({...command,issuer:{authority:"player"}}));
  rejects(()=>parseCommandEnvelope({...command,expectedBranchSequence:-1}));
  rejects(()=>parseCommandEnvelope({...command,extra:"no"}),"UNKNOWN_PROPERTY");
});
test("validates committed event ordering and provenance fields",()=>{
  assert.equal(parseDomainEvent(event).sequence,1);
  rejects(()=>parseDomainEvent({...event,sequence:0}));
  rejects(()=>parseDomainEvent({...event,causedByEventIds:["event-runtime"]}));
});
test("validates cross-record campaign indexes and active adventure invariant",()=>{
  const c=parseCampaign(campaign); const w=parseWorld(world); const a=parseAdventure(adventure);
  assert.doesNotThrow(()=>validateCampaignRelationships({campaign:c,worlds:[w],adventures:[a]}));
  rejects(()=>validateCampaignRelationships({campaign:c,worlds:[w],adventures:[{...a,status:"planned"}]}),"INVARIANT_VIOLATION");
  rejects(()=>validateCampaignRelationships({campaign:c,worlds:[],adventures:[a]}),"REFERENCE_MISMATCH");
});

import { parseGameCommand, parseGameEvent, SUPPORTED_GAME_COMMAND_TYPES, SUPPORTED_GAME_EVENT_TYPES } from "../../packages/domain/src";

test("closed command/event catalogues expose every initial discriminant",()=>{
  assert.equal(SUPPORTED_GAME_COMMAND_TYPES.length,23);
  assert.equal(new Set(SUPPORTED_GAME_COMMAND_TYPES).size,23);
  assert.equal(SUPPORTED_GAME_EVENT_TYPES.length,46);
  assert.equal(new Set(SUPPORTED_GAME_EVENT_TYPES).size,44);
});
test("typed command parser rejects unknown discriminants and malformed variant payloads",()=>{
  const valid={...command,type:"MOVE",payload:{actorEntityId:entityId,destinationZoneId:"zone-a",pathZoneIds:["zone-a"]}};
  assert.equal(parseGameCommand(valid).type,"MOVE");
  rejects(()=>parseGameCommand({...valid,type:"PATCH_STATE"}),"UNKNOWN_COMMAND");
  rejects(()=>parseGameCommand({...valid,payload:{...valid.payload,unexpected:true}}),"UNKNOWN_PROPERTY");
  rejects(()=>parseGameCommand({...valid,payload:{actorEntityId:entityId,destinationZoneId:"zone-a",pathZoneIds:"not-an-array"}}));
  rejects(()=>parseGameCommand({...valid,type:"RESOLVE_REACTION_TIMEOUT",payload:{windowId:"window-a",timedOutCandidateIds:[]}}),"FORBIDDEN");
});
test("typed event parser rejects unknown discriminants and malformed variant payloads",()=>{
  const valid={...event,type:"ENTITY_STABILIZED",payload:{entityId,sourceId:"healer",method:"medicine",resolutionEventId:"check-1"}};
  assert.equal(parseGameEvent(valid).type,"ENTITY_STABILIZED");
  rejects(()=>parseGameEvent({...valid,type:"STATE_PATCHED"}),"UNKNOWN_EVENT");
  rejects(()=>parseGameEvent({...valid,payload:{entityId,sourceId:"healer",method:"medicine",resolutionEventId:"check-1",extra:true}}),"UNKNOWN_PROPERTY");
  rejects(()=>parseGameEvent({...valid,type:"AUTHORITY_EPOCH_CHANGED",payload:{previousEpoch:4,newEpoch:4,checkpointSequence:1,newAuthorityId:"host"}}),"INVARIANT_VIOLATION");
});

test("nonlethal knockout and first-aid event payloads are strictly validated", () => {
  const attack = { ...event, type: "ATTACK_RESOLVED", payload: { attackerId: "source", targetId: "target", abilityId: "ability", attackType: "melee", hit: true, critical: false, attackTotal: 15, targetAC: 12, rollId: "roll" } };
  assert.doesNotThrow(() => parseGameEvent(attack));
  assert.throws(() => parseGameEvent({ ...attack, payload: { ...attack.payload, attackType: "reach" } }));
  const firstAid = { ...event, type: "ENTITY_FIRST_AID_APPLIED", payload: { entityId: "target", sourceId: "source", resolutionEventId: "check" } };
  assert.doesNotThrow(() => parseGameEvent(firstAid));
  const rest = { ...event, type: "REST_COMPLETED", payload: { entityId: "target", restType: "short", elapsedMinutes: 60, recoveredResourceIds: [], startEventId: "knockout" } };
  assert.doesNotThrow(() => parseGameEvent(rest));
  assert.throws(() => parseGameEvent({ ...rest, payload: { ...rest.payload, elapsedMinutes: 59 } }));
});

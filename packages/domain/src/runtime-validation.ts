import type { BranchFork, DomainEvent } from "./event";
import type { CommandEnvelope } from "./command";
import type {
  Adventure, Branch, Campaign, Encounter, EntityIdentity, GameEntity, JsonValue,
  Location, Scene, World, Zone,
} from "./model";

export type ValidationIssue = Readonly<{ path: string; code: string; message: string }>;
export class DomainValidationError extends Error {
  readonly issues: readonly ValidationIssue[];
  constructor(issues: readonly ValidationIssue[]) {
    super(issues.map((issue) => `${issue.path}: ${issue.message}`).join("; "));
    this.name = "DomainValidationError";
    this.issues = issues;
  }
}

const LIMITS = { string: 16_384, array: 10_000, depth: 32, nodes: 50_000 } as const;
type RecordValue = Record<string, unknown>;
function fail(path: string, message: string, code = "INVALID_VALUE"): never {
  throw new DomainValidationError([{ path, code, message }]);
}
function record(value: unknown, path: string, keys: readonly string[], optional: readonly string[] = []): RecordValue {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(path, "Expected an object");
  const obj = value as RecordValue;
  const prototype = Object.getPrototypeOf(obj);
  if (prototype !== Object.prototype && prototype !== null) fail(path, "Expected a plain data object");
  if (Reflect.ownKeys(obj).some((key) => typeof key !== "string")) fail(path, "Symbol keys are not supported");
  for (const key of keys) if (!Object.prototype.hasOwnProperty.call(obj, key) && !optional.includes(key)) fail(path + "." + key, "Required property is missing", "MISSING_PROPERTY");
  for (const key of Object.keys(obj)) if (!keys.includes(key) && !optional.includes(key)) fail(path + "." + key, "Unexpected property", "UNKNOWN_PROPERTY");
  return obj;
}
function str(value: unknown, path: string, max = 512): string {
  if (typeof value !== "string" || value.length < 1 || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) fail(path, "Expected a non-empty safe string");
  return value;
}
function id(value: unknown, path: string): string {
  const result = str(value, path, 128);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(result)) fail(path, "Malformed identifier", "INVALID_ID");
  return result;
}
function integer(value: unknown, path: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) fail(path, `Expected an integer from ${min} to ${max}`);
  return value;
}
function bool(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "Expected a boolean");
  return value;
}
function oneOf<T extends string>(value: unknown, path: string, choices: readonly T[]): T {
  if (typeof value !== "string" || !choices.includes(value as T)) fail(path, `Expected one of: ${choices.join(", ")}`);
  return value as T;
}
function date(value: unknown, path: string): string {
  const result = str(value, path, 64);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u.test(result) || !Number.isFinite(Date.parse(result))) fail(path, "Expected an ISO-8601 date-time with timezone");
  return result;
}
function array(value: unknown, path: string, validate: (v: unknown, p: string) => unknown): unknown[] {
  if (!Array.isArray(value) || value.length > LIMITS.array) fail(path, "Expected a bounded array");
  value.forEach((item, index) => validate(item, `${path}[${index}]`));
  return value;
}
function json(value: unknown, path: string, depth = 0, budget = { count: 0 }): asserts value is JsonValue {
  budget.count++;
  if (budget.count > LIMITS.nodes || depth > LIMITS.depth) fail(path, "JSON value exceeds complexity limits", "LIMIT_EXCEEDED");
  if (value === null || typeof value === "boolean") return;
  if (typeof value === "string") { str(value, path, LIMITS.string); return; }
  if (typeof value === "number") { if (!Number.isFinite(value)) fail(path, "Non-finite numbers are not valid JSON"); return; }
  if (Array.isArray(value)) { if (value.length > LIMITS.array) fail(path, "Array is too large", "LIMIT_EXCEEDED"); value.forEach((v, i) => json(v, `${path}[${i}]`, depth + 1, budget)); return; }
  if (typeof value === "object") {
    const obj = value as RecordValue;
    const prototype = Object.getPrototypeOf(obj);
    if (prototype !== Object.prototype && prototype !== null) fail(path, "JSON objects must be plain data objects");
    if (Reflect.ownKeys(obj).some((key) => typeof key !== "string")) fail(path, "JSON objects cannot contain symbol keys");
    for (const [key, child] of Object.entries(obj)) { str(key, path + ".<key>", 256); json(child, path + "." + key, depth + 1, budget); }
    return;
  }
  fail(path, "Value is not JSON-compatible");
}
function stringArray(v: unknown, p: string): void { array(v, p, (x, q) => str(x, q)); }
function idArray(v: unknown, p: string): void { array(v, p, id); }
function jsonRecord(v: unknown, p: string): void {
  if (v === null || typeof v !== "object" || Array.isArray(v)) fail(p, "Expected an object map");
  for (const [k, child] of Object.entries(v as RecordValue)) { str(k, p + ".<key>", 256); json(child, p + "." + k); }
}
function version(v: unknown, p: string): void { integer(v, p, 1, 1_000_000); }
function finish<T>(value: unknown, validate: (v: unknown) => void): T { validate(value); return value as T; }

export function parseGameEntity(value: unknown): GameEntity {
  return finish(value, (v) => {
    const root = record(v, "$", ["identity", "profile"]);
    const identity = record(root.identity, "$.identity", ["id","campaignId","name","kind","tags","visibility","createdAt","updatedAt"]);
    id(identity.id, "$.identity.id"); id(identity.campaignId, "$.identity.campaignId"); str(identity.name, "$.identity.name");
    const kind = oneOf(identity.kind, "$.identity.kind", ["character","creature"] as const);
    stringArray(identity.tags, "$.identity.tags"); oneOf(identity.visibility, "$.identity.visibility", ["public","party","secret"] as const);
    date(identity.createdAt, "$.identity.createdAt"); date(identity.updatedAt, "$.identity.updatedAt");
    const profile = record(root.profile, "$.profile", kind === "character"
      ? ["id","entityId","data","schemaVersion","characterRole","playerId"]
      : ["id","entityId","data","schemaVersion","creatureType"], kind === "creature" ? ["creatureType"] : []);
    id(profile.id, "$.profile.id"); id(profile.entityId, "$.profile.entityId");
    if (profile.entityId !== identity.id) fail("$.profile.entityId", "Must match identity.id", "REFERENCE_MISMATCH");
    jsonRecord(profile.data, "$.profile.data"); version(profile.schemaVersion, "$.profile.schemaVersion");
    if (kind === "character") {
      const role = oneOf(profile.characterRole, "$.profile.characterRole", ["player-character","non-player-character"] as const);
      if (role === "player-character") id(profile.playerId, "$.profile.playerId");
      else if ("playerId" in profile) fail("$.profile.playerId", "NPC profiles must not contain playerId", "FORBIDDEN_PROPERTY");
    } else if (profile.creatureType !== undefined) str(profile.creatureType, "$.profile.creatureType");
  });
}

export function parseCampaign(value: unknown): Campaign {
  return finish(value, (v) => {
    const o=record(v,"$",["id","name","rules","contentPacks","worldIds","adventureIds","entityIds","branchIds","createdAt","updatedAt","schemaVersion"],["activeAdventureId"]);
    id(o.id,"$.id"); str(o.name,"$.name");
    const r=record(o.rules,"$.rules",["profileId","profileVersion","dials"]); id(r.profileId,"$.rules.profileId"); str(r.profileVersion,"$.rules.profileVersion"); jsonRecord(r.dials,"$.rules.dials");
    array(o.contentPacks,"$.contentPacks",(x,p)=>{const c=record(x,p,["id","version","contentHash"]);id(c.id,p+".id");str(c.version,p+".version");str(c.contentHash,p+".contentHash");});
    for (const k of ["worldIds","adventureIds","entityIds","branchIds"]) idArray(o[k],"$."+k);
    if(o.activeAdventureId!==undefined) id(o.activeAdventureId,"$.activeAdventureId");
    date(o.createdAt,"$.createdAt"); date(o.updatedAt,"$.updatedAt"); version(o.schemaVersion,"$.schemaVersion");
  });
}
export function parseWorld(value: unknown): World { return finish(value,v=>{const o=record(v,"$",["id","campaignId","name","locationIds","metadata","schemaVersion"]);id(o.id,"$.id");id(o.campaignId,"$.campaignId");str(o.name,"$.name");idArray(o.locationIds,"$.locationIds");jsonRecord(o.metadata,"$.metadata");version(o.schemaVersion,"$.schemaVersion");});}
export function parseAdventure(value: unknown): Adventure { return finish(value,v=>{const o=record(v,"$",["id","campaignId","worldId","name","sceneIds","status","metadata","schemaVersion"]);for(const k of ["id","campaignId","worldId"])id(o[k],"$."+k);str(o.name,"$.name");idArray(o.sceneIds,"$.sceneIds");oneOf(o.status,"$.status",["planned","active","completed","archived"] as const);jsonRecord(o.metadata,"$.metadata");version(o.schemaVersion,"$.schemaVersion");});}
export function parseLocation(value: unknown): Location { return finish(value,v=>{const o=record(v,"$",["id","campaignId","worldId","name","zoneIds","tags","schemaVersion"],["description"]);for(const k of ["id","campaignId","worldId"])id(o[k],"$."+k);str(o.name,"$.name");if(o.description!==undefined)str(o.description,"$.description",LIMITS.string);idArray(o.zoneIds,"$.zoneIds");stringArray(o.tags,"$.tags");version(o.schemaVersion,"$.schemaVersion");});}
export function parseZone(value: unknown): Zone { return finish(value,v=>{const o=record(v,"$",["id","campaignId","locationId","name","adjacentZoneIds","features","hazards","schemaVersion"]);for(const k of ["id","campaignId","locationId"])id(o[k],"$."+k);str(o.name,"$.name");idArray(o.adjacentZoneIds,"$.adjacentZoneIds");stringArray(o.features,"$.features");stringArray(o.hazards,"$.hazards");version(o.schemaVersion,"$.schemaVersion");});}
export function parseScene(value: unknown): Scene { return finish(value,v=>{const o=record(v,"$",["id","campaignId","adventureId","encounterIds","title","status","schemaVersion"],["locationId"]);for(const k of ["id","campaignId","adventureId"])id(o[k],"$."+k);if(o.locationId!==undefined)id(o.locationId,"$.locationId");idArray(o.encounterIds,"$.encounterIds");str(o.title,"$.title");oneOf(o.status,"$.status",["pending","active","resolved","archived"] as const);version(o.schemaVersion,"$.schemaVersion");});}
export function parseEncounter(value: unknown): Encounter { return finish(value,v=>{const o=record(v,"$",["id","campaignId","sceneId","participants","engagements","status","schemaVersion"]);for(const k of ["id","campaignId","sceneId"])id(o[k],"$."+k);array(o.participants,"$.participants",(x,p)=>{const a=record(x,p,["entityId","zoneId"]);id(a.entityId,p+".entityId");id(a.zoneId,p+".zoneId");});array(o.engagements,"$.engagements",(x,p)=>{const e=record(x,p,["id","encounterId","entityA","entityB","createdAtSequence","createdBy","active"]);for(const k of ["id","encounterId","entityA","entityB"])id(e[k],p+"."+k);if(e.entityA===e.entityB)fail(p,"Engagement endpoints must differ");integer(e.createdAtSequence,p+".createdAtSequence");oneOf(e.createdBy,p+".createdBy",["attack","move","grapple","zone-entry","manual-rule"] as const);bool(e.active,p+".active");if(e.encounterId!==o.id)fail(p+".encounterId","Must match containing encounter","REFERENCE_MISMATCH");});oneOf(o.status,"$.status",["pending","active","resolved","abandoned"] as const);version(o.schemaVersion,"$.schemaVersion");const participants=o.participants as RecordValue[];const ids=participants.map(x=>x.entityId);if(new Set(ids).size!==ids.length)fail("$.participants","Duplicate participant entity");for(let i=0;i<(o.engagements as RecordValue[]).length;i++){const e=(o.engagements as RecordValue[])[i]!;if(!ids.includes(e.entityA)||!ids.includes(e.entityB))fail("$.engagements["+i+"]","Both endpoints must be encounter participants","UNKNOWN_REFERENCE");}});}
export function parseBranch(value: unknown): Branch { return finish(value,v=>{const o=record(v,"$",["id","campaignId","name","headSequence","createdAt","schemaVersion"],["parentBranchId","forkedFromSequence"]);id(o.id,"$.id");id(o.campaignId,"$.campaignId");str(o.name,"$.name");integer(o.headSequence,"$.headSequence");date(o.createdAt,"$.createdAt");version(o.schemaVersion,"$.schemaVersion");if(o.parentBranchId!==undefined)id(o.parentBranchId,"$.parentBranchId");if(o.forkedFromSequence!==undefined)integer(o.forkedFromSequence,"$.forkedFromSequence");if((o.parentBranchId===undefined)!==(o.forkedFromSequence===undefined))fail("$","parentBranchId and forkedFromSequence must appear together");if(o.forkedFromSequence!==undefined && (o.forkedFromSequence as number)> (o.headSequence as number))fail("$.forkedFromSequence","Cannot exceed branch head");});}
export function parseCommandEnvelope(value: unknown): CommandEnvelope {
  return finish(value,v=>{const o=record(v,"$",["id","campaignId","branchId","type","payload","issuer","expectedBranchSequence","authorityEpoch","idempotencyKey","createdAt","schemaVersion"]);for(const k of ["id","campaignId","branchId","idempotencyKey"])id(o[k],"$."+k);str(o.type,"$.type",128);json(o.payload,"$.payload");const issuer=record(o.issuer,"$.issuer",["authority"],["userId","playerId","actorEntityId"]);oneOf(issuer.authority,"$.issuer.authority",["player","host","system"] as const);for(const k of ["userId","playerId","actorEntityId"])if(issuer[k]!==undefined)id(issuer[k],"$.issuer."+k);if(issuer.authority==="player" && issuer.playerId===undefined)fail("$.issuer.playerId","Player commands require playerId");if(issuer.authority==="system" && issuer.actorEntityId!==undefined)fail("$.issuer.actorEntityId","System issuer cannot impersonate an actor");integer(o.expectedBranchSequence,"$.expectedBranchSequence");integer(o.authorityEpoch,"$.authorityEpoch",1);date(o.createdAt,"$.createdAt");version(o.schemaVersion,"$.schemaVersion");});
}
export function parseDomainEvent<T extends DomainEvent = DomainEvent>(value: unknown): T {
  return finish(value,v=>{const o=record(v,"$",["id","campaignId","branchId","sequence","authorityEpoch","type","payload","causedByEventIds","configRevision","rulesetVersion","committedAt","schemaVersion"],["commandId","actorPlayerId"]);for(const k of ["id","campaignId","branchId"])id(o[k],"$."+k);integer(o.sequence,"$.sequence",1);integer(o.authorityEpoch,"$.authorityEpoch",1);if(o.commandId!==undefined)id(o.commandId,"$.commandId");if(o.actorPlayerId!==undefined)id(o.actorPlayerId,"$.actorPlayerId");str(o.type,"$.type",128);json(o.payload,"$.payload");idArray(o.causedByEventIds,"$.causedByEventIds");if((o.causedByEventIds as string[]).includes(o.id as string))fail("$.causedByEventIds","Event cannot cause itself");integer(o.configRevision,"$.configRevision",1);str(o.rulesetVersion,"$.rulesetVersion",128);date(o.committedAt,"$.committedAt");version(o.schemaVersion,"$.schemaVersion");});
}
export function parseBranchFork(value: unknown): BranchFork {
  return finish(value,v=>{const o=record(v,"$",["newBranchId","sourceBranchId","sourceSequence","createdAt"]);id(o.newBranchId,"$.newBranchId");id(o.sourceBranchId,"$.sourceBranchId");if(o.newBranchId===o.sourceBranchId)fail("$.newBranchId","Fork must create a distinct branch");integer(o.sourceSequence,"$.sourceSequence");date(o.createdAt,"$.createdAt");});
}

/** Cross-record invariants that cannot be checked by validating records independently. */
export function validateCampaignRelationships(input: {
  campaign: Campaign; worlds: readonly World[]; adventures: readonly Adventure[];
}): void {
  const {campaign,worlds,adventures}=input;
  const worldIds=new Set(worlds.map(x=>x.id)); const adventureIds=new Set(adventures.map(x=>x.id));
  if(new Set(campaign.worldIds).size!==campaign.worldIds.length || campaign.worldIds.some(x=>!worldIds.has(x))) fail("$.campaign.worldIds","Must uniquely index supplied worlds","REFERENCE_MISMATCH");
  if(new Set(campaign.adventureIds).size!==campaign.adventureIds.length || campaign.adventureIds.some(x=>!adventureIds.has(x))) fail("$.campaign.adventureIds","Must uniquely index supplied adventures","REFERENCE_MISMATCH");
  for(const w of worlds) if(w.campaignId!==campaign.id) fail("$.worlds","World belongs to another campaign","REFERENCE_MISMATCH");
  for(const a of adventures) if(a.campaignId!==campaign.id || !worldIds.has(a.worldId)) fail("$.adventures","Adventure campaign/world reference is invalid","REFERENCE_MISMATCH");
  const active=adventures.filter(x=>x.status==="active");
  if(campaign.activeAdventureId===undefined ? active.length!==0 : active.length!==1 || active[0]?.id!==campaign.activeAdventureId) fail("$.campaign.activeAdventureId","Must identify the only active adventure, or be absent when none is active","INVARIANT_VIOLATION");
}

import { GAME_COMMAND_TYPES, type GameCommand, type GameCommandType } from "./command";
import { GAME_EVENT_TYPES, type GameEvent, type GameEventType } from "./event";

type FieldKind = "id" | "string" | "number" | "boolean" | "json" | "ids" | "jsonArray" | "damagePackets";
type PayloadSchema = Readonly<Record<string, FieldKind>>;
const COMMAND_SCHEMAS: Readonly<Record<GameCommandType, PayloadSchema>> = {
  SUBMIT_ACTION:{actorEntityId:"id",intent:"json"}, MOVE:{actorEntityId:"id",destinationZoneId:"id",pathZoneIds:"ids"},
  ATTACK:{actorEntityId:"id",targetEntityId:"id",abilityId:"id",mode:"string"},
  USE_ABILITY:{actorEntityId:"id",abilityId:"id",targetEntityIds:"ids",targetZoneIds:"ids"},
  USE_ITEM:{actorEntityId:"id",itemId:"id",targetEntityIds:"ids",quantity:"number"},
  REACTION_CHOICE:{actorEntityId:"id",windowId:"id",candidateId:"id",choice:"string"},
  END_TURN:{actorEntityId:"id",turnId:"id"}, REST:{actorEntityId:"id",restType:"string",durationMinutes:"number"},
  LEVEL_UP_CHOICE:{actorEntityId:"id",targetLevel:"number",choiceId:"id",selectedValue:"json"},
  OPEN_SCENE:{sceneId:"id"}, CLOSE_SCENE:{sceneId:"id",outcome:"string"},
  START_ENCOUNTER:{encounterId:"id",participants:"jsonArray"}, END_ENCOUNTER:{encounterId:"id",outcome:"string"},
  SET_PARTICIPANT_ZONE:{encounterId:"id",entityId:"id",zoneId:"id"},
  CONFIGURE_CAMPAIGN:{changes:"json",effectiveAt:"string"}, UPDATE_PLAYER_EXPERIENCE:{playerId:"id",preferences:"json"},
  JOIN_SESSION:{playerId:"id",inviteCredential:"string"}, LEAVE_SESSION:{playerId:"id"},
  CREATE_BRANCH:{sourceBranchId:"id",sourceSequence:"number",name:"string"}, SWITCH_BRANCH:{branchId:"id"},
  RESOLVE_REACTION_TIMEOUT:{windowId:"id",timedOutCandidateIds:"ids"},
  ADVANCE_ENCOUNTER_SCHEDULER:{encounterId:"id",schedulerToken:"string"},
  APPLY_CONTENT_MIGRATION:{migrationId:"id",fromVersion:"string",toVersion:"string"},
};
const EVENT_SCHEMAS: Readonly<Record<GameEventType, PayloadSchema>> = {
  DICE_ROLLED:{rollId:"id",purpose:"string",formula:"string",seedReference:"string",faces:"jsonArray",modifiers:"jsonArray",total:"number"},
  CHECK_RESOLVED:{actorEntityId:"id",ability:"string",skillId:"id",targetEntityId:"id",dc:"number",total:"number",margin:"number",outcome:"string",rollId:"id"},
  CONTEST_RESOLVED:{initiatorId:"id",defenderId:"id",totals:"json",winnerId:"id",rollIds:"ids"},
  ATTACK_RESOLVED:{attackerId:"id",targetId:"id",abilityId:"id",attackType:"string",hit:"boolean",critical:"boolean",attackTotal:"number",targetAC:"number",rollId:"id"},
  DAMAGE_APPLIED:{sourceId:"id",targetId:"id",packets:"damagePackets",totalAfterMitigation:"number",hpLost:"number",tempHpLost:"number",critical:"boolean",zeroHpOutcome:"string",zeroHpReason:"string",attackEventId:"id",dropZoneId:"id"},
  HEALING_APPLIED:{sourceId:"id",targetId:"id",requestedAmount:"number",hpGained:"number"},
  ENTITY_DEFEATED:{entityId:"id",causeEventId:"id",defeatedState:"json"}, ENTITY_STABILIZED:{entityId:"id",sourceId:"id",method:"string",resolutionEventId:"id"}, ENTITY_FIRST_AID_APPLIED:{entityId:"id",sourceId:"id",resolutionEventId:"id"}, DEATH_SAVE_RESOLVED:{entityId:"id",rollEventId:"id",d20:"number"},
  RESOURCE_SPENT:{entityId:"id",resourceId:"id",amount:"number",remaining:"number"},
  RESOURCE_RESTORED:{entityId:"id",resourceId:"id",amount:"number",remaining:"number",reason:"string"},
  ENTITY_MOVED:{encounterId:"id",entityId:"id",fromZoneId:"id",toZoneId:"id",traversedZoneIds:"ids"},
  ENGAGEMENT_STARTED:{engagementId:"id",encounterId:"id",entityA:"id",entityB:"id",reason:"string"},
  ENGAGEMENT_ENDED:{engagementId:"id",encounterId:"id",reason:"string"},
  ENCOUNTER_STARTED:{encounterId:"id",participantIds:"ids",initiativeOrder:"ids",round:"number"},
  TURN_STARTED:{encounterId:"id",actorId:"id",turnId:"id",round:"number"}, TURN_ENDED:{encounterId:"id",actorId:"id",turnId:"id",round:"number"},
  ENCOUNTER_ENDED:{encounterId:"id",outcome:"string"}, CONDITION_APPLIED:{conditionInstance:"json"},
  CONDITION_SUPPRESSED:{conditionId:"id",suppressorId:"id",reason:"string"},
  CONDITION_REACTIVATED:{conditionId:"id",reason:"string"}, CONDITION_EXPIRED:{conditionId:"id",reason:"string"},
  CONDITION_REMOVED:{conditionId:"id",removerId:"id",reason:"string"},
  CONCENTRATION_STARTED:{entityId:"id",concentrationId:"id",effectId:"id"},
  CONCENTRATION_BROKEN:{entityId:"id",concentrationId:"id",reason:"string",causeEventId:"id"},
  ITEM_GRANTED:{entityId:"id",itemId:"id",quantity:"number",sourceId:"id"},
  ITEM_HELD:{entityId:"id",itemId:"id",quantity:"number"}, ITEM_DROPPED:{entityId:"id",itemId:"id",quantity:"number",zoneId:"id",reason:"string"},
  ITEM_CONSUMED:{entityId:"id",itemId:"id",quantity:"number",reason:"string"},
  ITEM_TRANSFERRED:{fromEntityId:"id",toEntityId:"id",itemId:"id",quantity:"number"},
  REST_COMPLETED:{entityId:"id",restType:"string",elapsedMinutes:"number",recoveredResourceIds:"ids",startEventId:"id"},
  LEVEL_UP_APPLIED:{entityId:"id",fromLevel:"number",toLevel:"number",selectedChoices:"jsonArray"},
  CAMPAIGN_CONFIG_CHANGED:{previousRevision:"number",configRevision:"number",changes:"json",effectiveAt:"string"},
  PLAYER_EXPERIENCE_UPDATED:{playerId:"id",preferences:"json"}, SCENE_OPENED:{sceneId:"id"},
  SCENE_CLOSED:{sceneId:"id",outcome:"string"},
  BRANCH_CREATED:{branchId:"id",sourceBranchId:"id",sourceSequence:"number"},
  SESSION_MEMBER_JOINED:{playerId:"id",membershipRole:"string"}, SESSION_MEMBER_LEFT:{playerId:"id",reason:"string"},
  CONTENT_MIGRATION_APPLIED:{migrationId:"id",fromVersion:"string",toVersion:"string",affectedRecordIds:"ids"},
  AUTHORITY_EPOCH_CHANGED:{previousEpoch:"number",newEpoch:"number",checkpointSequence:"number",newAuthorityId:"id"},
  REACTION_WINDOW_OPENED:{windowId:"id",triggerEventId:"id",eligibleCandidateIds:"ids",deadline:"string",resolutionPolicy:"string"},
  REACTION_WINDOW_CLOSED:{windowId:"id",resolutionOrder:"ids",declinedCandidateIds:"ids",timedOutCandidateIds:"ids"},
  PRONE_APPLIED:{entityId:"id",sourceId:"id",reason:"string"}, PRONE_REMOVED:{entityId:"id",sourceId:"id",reason:"string"},
};
function validatePayload(value: unknown, path: string, schema: PayloadSchema, optionalFields: readonly string[] = [], refinements?: (o: RecordValue) => void): void {
  const o=record(value,path,Object.keys(schema),optionalFields);
  for (const [key,kind] of Object.entries(schema)) {
    if (o[key] === undefined && optionalFields.includes(key)) continue;
    const p=path+"."+key, v=o[key];
    if(kind==="id") id(v,p);
    else if(kind==="string") str(v,p);
    else if(kind==="number") { if(typeof v!=="number" || !Number.isFinite(v)) fail(p,"Expected finite number"); }
    else if(kind==="boolean") bool(v,p);
    else if(kind==="json") json(v,p);
    else if(kind==="ids") idArray(v,p);
    else if(kind==="jsonArray") array(v,p,(x,q)=>json(x,q));
    else if(kind==="damagePackets") array(v,p,(x,q)=>{const packet=record(x,q,["damageType","amountAfterMitigation"]);str(packet.damageType,q+".damageType");integer(packet.amountAfterMitigation,q+".amountAfterMitigation");});
  }
  refinements?.(o);
}
export function parseGameCommand(value: unknown): GameCommand {
  parseCommandEnvelope(value);
  const o=value as RecordValue;
  if(typeof o.type!=="string" || !Object.prototype.hasOwnProperty.call(COMMAND_SCHEMAS,o.type)) fail("$.type","Unknown command type","UNKNOWN_COMMAND");
  const type=o.type as GameCommandType;
  const optionalFields: Partial<Record<GameCommandType, readonly string[]>> = { ATTACK:["mode"], USE_ABILITY:["targetZoneIds"], USE_ITEM:["quantity"] };
  validatePayload(o.payload,"$.GameCommand.payload",COMMAND_SCHEMAS[type],optionalFields[type] ?? [],(p)=>{
    if(type==="REACTION_CHOICE") oneOf(p.choice,"$.payload.choice",["accept","decline"] as const);
    if(type==="REST") { oneOf(p.restType,"$.payload.restType",["short","long"] as const); integer(p.durationMinutes,"$.payload.durationMinutes",1); }
    if(type==="CONFIGURE_CAMPAIGN") oneOf(p.effectiveAt,"$.payload.effectiveAt",["immediate","nextScene","nextEncounter"] as const);
    if(type==="START_ENCOUNTER") array(p.participants,"$.payload.participants",(x,q)=>{const v=record(x,q,["entityId","zoneId"]);id(v.entityId,q+".entityId");id(v.zoneId,q+".zoneId");});
    if(type==="LEVEL_UP_CHOICE") integer(p.targetLevel,"$.payload.targetLevel",2,20);
    if(type==="USE_ITEM" && p.quantity!==undefined) integer(p.quantity,"$.payload.quantity",1);
  });
  const authority=(o.issuer as RecordValue).authority;
  if((type==="RESOLVE_REACTION_TIMEOUT"||type==="ADVANCE_ENCOUNTER_SCHEDULER"||type==="APPLY_CONTENT_MIGRATION") && authority!=="system") fail("$.issuer.authority","This command requires system authority","FORBIDDEN");
  if((type==="JOIN_SESSION"||type==="LEAVE_SESSION"||type==="CREATE_BRANCH"||type==="SWITCH_BRANCH"||type==="CONFIGURE_CAMPAIGN"||type==="SET_PARTICIPANT_ZONE") && authority==="player") fail("$.issuer.authority","This command requires host or system authority","FORBIDDEN");
  return value as GameCommand;
}
export function parseGameEvent(value: unknown): GameEvent {
  parseDomainEvent(value);
  const o=value as RecordValue;
  if(typeof o.type!=="string" || !Object.prototype.hasOwnProperty.call(EVENT_SCHEMAS,o.type)) fail("$.type","Unknown event type","UNKNOWN_EVENT");
  const type=o.type as GameEventType;
  const optionalFields: Partial<Record<GameEventType, readonly string[]>> = { CHECK_RESOLVED:["skillId","targetEntityId"], CONCENTRATION_BROKEN:["causeEventId"], DAMAGE_APPLIED:["zeroHpOutcome","zeroHpReason","attackEventId","dropZoneId"], REST_COMPLETED:["startEventId"] };
  validatePayload(o.payload,"$.GameEvent.payload",EVENT_SCHEMAS[type],optionalFields[type] ?? [],(p)=>{
    if(type==="DAMAGE_APPLIED") {
      integer(p.totalAfterMitigation,"$.payload.totalAfterMitigation");
      integer(p.hpLost,"$.payload.hpLost");
      integer(p.tempHpLost,"$.payload.tempHpLost");
      bool(p.critical,"$.payload.critical");
      if(p.zeroHpOutcome!==undefined) oneOf(p.zeroHpOutcome,"$.payload.zeroHpOutcome",["unconscious","dead","knocked-out"] as const);
      if(p.zeroHpReason!==undefined) oneOf(p.zeroHpReason,"$.payload.zeroHpReason",["dies-at-zero","massive-damage","nonlethal-melee"] as const);
      if(p.zeroHpOutcome==="dead" && p.zeroHpReason===undefined) fail("$.payload.zeroHpReason","A dead zero-HP outcome requires a reason","INVARIANT_VIOLATION");
      if(p.zeroHpOutcome==="knocked-out" && (p.zeroHpReason!=="nonlethal-melee" || p.attackEventId===undefined)) fail("$.payload.attackEventId","A nonlethal knockout requires a melee attack reference and nonlethal-melee reason","INVARIANT_VIOLATION");
      if(p.zeroHpOutcome!=="knocked-out" && (p.zeroHpReason==="nonlethal-melee" || p.attackEventId!==undefined)) fail("$.payload.attackEventId","Attack reference and nonlethal reason are only valid for a knockout","INVARIANT_VIOLATION");
      if(p.dropZoneId!==undefined && p.zeroHpOutcome!=="unconscious" && p.zeroHpOutcome!=="knocked-out") fail("$.payload.dropZoneId","A drop zone is only valid for an Unconscious outcome","INVARIANT_VIOLATION");
      if(p.zeroHpOutcome==="unconscious" && p.zeroHpReason!==undefined) fail("$.payload.zeroHpReason","An unconscious zero-HP outcome must not carry an instant-death reason","INVARIANT_VIOLATION");
      if(p.zeroHpOutcome===undefined && p.zeroHpReason!==undefined) fail("$.payload.zeroHpOutcome","A zero-HP reason requires an outcome","INVARIANT_VIOLATION");
      const packetTotal=(p.packets as RecordValue[]).reduce((sum,packet)=>sum+(packet.amountAfterMitigation as number),0);
      if(packetTotal!==p.totalAfterMitigation) fail("$.payload.totalAfterMitigation","Must equal the sum of packet amounts after mitigation","INVARIANT_VIOLATION");
    }
    if(type==="HEALING_APPLIED") {
      integer(p.requestedAmount,"$.payload.requestedAmount");
      integer(p.hpGained,"$.payload.hpGained");
      if((p.hpGained as number)>(p.requestedAmount as number)) fail("$.payload.hpGained","Cannot exceed requested healing","INVARIANT_VIOLATION");
    }
    if(type==="ITEM_GRANTED" || type==="ITEM_CONSUMED" || type==="ITEM_TRANSFERRED" || type==="ITEM_HELD" || type==="ITEM_DROPPED") integer(p.quantity,"$.payload.quantity",1);
    if(type==="ITEM_DROPPED" && (p.reason as string).trim().length===0) fail("$.payload.reason","Must be a non-empty drop reason");
    if(type==="DEATH_SAVE_RESOLVED") integer(p.d20,"$.payload.d20",1,20);
    if(type==="PRONE_APPLIED" || type==="PRONE_REMOVED") { if((p.reason as string).trim().length===0) fail("$.payload.reason","Must be a non-empty reason"); }
    if(type==="REST_COMPLETED") { oneOf(p.restType,"$.payload.restType",["short","long"] as const); integer(p.elapsedMinutes,"$.payload.elapsedMinutes",1); if(p.restType==="short" && (p.elapsedMinutes as number)<60) fail("$.payload.elapsedMinutes","A completed Short Rest requires at least 60 minutes","INVARIANT_VIOLATION"); }
    if(type==="ATTACK_RESOLVED") { oneOf(p.attackType,"$.payload.attackType",["melee","ranged"] as const); bool(p.hit,"$.payload.hit"); bool(p.critical,"$.payload.critical"); }
    if(type==="DICE_ROLLED") { array(p.faces,"$.payload.faces",(x,q)=>integer(x,q,1)); }
    if(type==="CAMPAIGN_CONFIG_CHANGED" && (p.configRevision as number)<=(p.previousRevision as number)) fail("$.payload.configRevision","Must exceed previous revision","INVARIANT_VIOLATION");
    if(type==="AUTHORITY_EPOCH_CHANGED" && (p.newEpoch as number)<=(p.previousEpoch as number)) fail("$.payload.newEpoch","Must increase authority epoch","INVARIANT_VIOLATION");
    if(type==="LEVEL_UP_APPLIED" && (p.toLevel as number)<=(p.fromLevel as number)) fail("$.payload.toLevel","Must exceed prior level","INVARIANT_VIOLATION");
  });
  return value as GameEvent;
}

export const SUPPORTED_GAME_COMMAND_TYPES = GAME_COMMAND_TYPES;
export const SUPPORTED_GAME_EVENT_TYPES = GAME_EVENT_TYPES;

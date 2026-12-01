import type { BranchId, CampaignId, CommandId, EventId, PlayerId } from "./ids";
import type { ISODateTime, JsonValue } from "./model";

/** Broad event envelope retained for transport compatibility; use parseGameEvent at trust boundaries. */
export interface DomainEvent<TType extends string = string, TPayload = JsonValue> {
  readonly id: EventId; readonly campaignId: CampaignId; readonly branchId: BranchId;
  readonly sequence: number; readonly authorityEpoch: number; readonly commandId?: CommandId;
  readonly actorPlayerId?: PlayerId; readonly type: TType; readonly payload: TPayload;
  readonly causedByEventIds: readonly EventId[]; readonly configRevision: number;
  readonly rulesetVersion: string; readonly committedAt: ISODateTime; readonly schemaVersion: number;
}
type Id = string; type Ids = readonly string[]; type Obj = Readonly<Record<string, JsonValue>>;
export interface DamagePacket { readonly damageType: string; readonly amountAfterMitigation: number; }
export interface EventPayloads {
  DICE_ROLLED: { rollId: Id; purpose: string; formula: string; seedReference: string; faces: readonly number[]; modifiers: readonly JsonValue[]; total: number };
  CHECK_RESOLVED: { actorEntityId: Id; ability: string; skillId?: Id; targetEntityId?: Id; dc: number; total: number; margin: number; outcome: string; rollId: Id };
  CONTEST_RESOLVED: { initiatorId: Id; defenderId: Id; totals: Obj; winnerId: Id; rollIds: Ids };
  ATTACK_RESOLVED: { attackerId: Id; targetId: Id; abilityId: Id; attackType: "melee" | "ranged"; hit: boolean; critical: boolean; attackTotal: number; targetAC: number; rollId: Id };
  DAMAGE_APPLIED: { sourceId: Id; targetId: Id; packets: readonly DamagePacket[]; totalAfterMitigation: number; hpLost: number; tempHpLost: number; critical: boolean; zeroHpOutcome?: "unconscious" | "dead" | "knocked-out"; zeroHpReason?: "dies-at-zero" | "massive-damage" | "nonlethal-melee"; attackEventId?: Id; dropZoneId?: Id };
  HEALING_APPLIED: { sourceId: Id; targetId: Id; requestedAmount: number; hpGained: number };
  ENTITY_DEFEATED: { entityId: Id; causeEventId: Id; defeatedState: Obj };
  ENTITY_STABILIZED: { entityId: Id; sourceId: Id; method: string; resolutionEventId: Id };
  ENTITY_FIRST_AID_APPLIED: { entityId: Id; sourceId: Id; resolutionEventId: Id };
  DEATH_SAVE_RESOLVED: { entityId: Id; rollEventId: Id; d20: number };
  RESOURCE_SPENT: { entityId: Id; resourceId: Id; amount: number; remaining: number };
  RESOURCE_RESTORED: { entityId: Id; resourceId: Id; amount: number; remaining: number; reason: string };
  ENTITY_MOVED: { encounterId: Id; entityId: Id; fromZoneId: Id; toZoneId: Id; traversedZoneIds: Ids };
  ENGAGEMENT_STARTED: { engagementId: Id; encounterId: Id; entityA: Id; entityB: Id; reason: string };
  ENGAGEMENT_ENDED: { engagementId: Id; encounterId: Id; reason: string };
  ENCOUNTER_STARTED: { encounterId: Id; participantIds: Ids; initiativeOrder: Ids; round: number };
  TURN_STARTED: { encounterId: Id; actorId: Id; turnId: Id; round: number };
  TURN_ENDED: { encounterId: Id; actorId: Id; turnId: Id; round: number };
  ENCOUNTER_ENDED: { encounterId: Id; outcome: string };
  CONDITION_APPLIED: { conditionInstance: Obj };
  CONDITION_SUPPRESSED: { conditionId: Id; suppressorId: Id; reason: string };
  CONDITION_REACTIVATED: { conditionId: Id; reason: string };
  CONDITION_EXPIRED: { conditionId: Id; reason: string };
  CONDITION_REMOVED: { conditionId: Id; removerId: Id; reason: string };
  CONCENTRATION_STARTED: { entityId: Id; concentrationId: Id; effectId: Id };
  CONCENTRATION_BROKEN: { entityId: Id; concentrationId: Id; reason: string; causeEventId?: Id };
  ITEM_GRANTED: { entityId: Id; itemId: Id; quantity: number; sourceId: Id };
  ITEM_HELD: { entityId: Id; itemId: Id; quantity: number };
  ITEM_DROPPED: { entityId: Id; itemId: Id; quantity: number; zoneId: Id; reason: string };
  ITEM_CONSUMED: { entityId: Id; itemId: Id; quantity: number; reason: string };
  ITEM_TRANSFERRED: { fromEntityId: Id; toEntityId: Id; itemId: Id; quantity: number };
  REST_COMPLETED: { entityId: Id; restType: "short" | "long"; elapsedMinutes: number; recoveredResourceIds: Ids; startEventId?: Id };
  PRONE_APPLIED: { entityId: Id; sourceId: Id; reason: string };
  PRONE_REMOVED: { entityId: Id; sourceId: Id; reason: string };
  LEVEL_UP_APPLIED: { entityId: Id; fromLevel: number; toLevel: number; selectedChoices: readonly JsonValue[] };
  CAMPAIGN_CONFIG_CHANGED: { previousRevision: number; configRevision: number; changes: Obj; effectiveAt: string };
  PLAYER_EXPERIENCE_UPDATED: { playerId: Id; preferences: Obj };
  SCENE_OPENED: { sceneId: Id };
  SCENE_CLOSED: { sceneId: Id; outcome: string };
  BRANCH_CREATED: { branchId: Id; sourceBranchId: Id; sourceSequence: number };
  SESSION_MEMBER_JOINED: { playerId: Id; membershipRole: string };
  SESSION_MEMBER_LEFT: { playerId: Id; reason: string };
  CONTENT_MIGRATION_APPLIED: { migrationId: Id; fromVersion: string; toVersion: string; affectedRecordIds: Ids };
  AUTHORITY_EPOCH_CHANGED: { previousEpoch: number; newEpoch: number; checkpointSequence: number; newAuthorityId: Id };
  REACTION_WINDOW_OPENED: { windowId: Id; triggerEventId: Id; eligibleCandidateIds: Ids; deadline: string; resolutionPolicy: string };
  REACTION_WINDOW_CLOSED: { windowId: Id; resolutionOrder: Ids; declinedCandidateIds: Ids; timedOutCandidateIds: Ids };
}
export const GAME_EVENT_TYPES = [ "DICE_ROLLED","CHECK_RESOLVED","CONTEST_RESOLVED","ATTACK_RESOLVED","DAMAGE_APPLIED","HEALING_APPLIED","ENTITY_DEFEATED","ENTITY_STABILIZED","ENTITY_FIRST_AID_APPLIED","DEATH_SAVE_RESOLVED","RESOURCE_SPENT","RESOURCE_RESTORED","ENTITY_MOVED","ENGAGEMENT_STARTED","ENGAGEMENT_ENDED","ENCOUNTER_STARTED","TURN_STARTED","TURN_ENDED","ENCOUNTER_ENDED","CONDITION_APPLIED","CONDITION_SUPPRESSED","CONDITION_REACTIVATED","CONDITION_EXPIRED","CONDITION_REMOVED","CONCENTRATION_STARTED","CONCENTRATION_BROKEN","ITEM_GRANTED","ITEM_CONSUMED","ITEM_TRANSFERRED","ITEM_HELD","ITEM_DROPPED","REST_COMPLETED","LEVEL_UP_APPLIED","CAMPAIGN_CONFIG_CHANGED","PLAYER_EXPERIENCE_UPDATED","SCENE_OPENED","SCENE_CLOSED","BRANCH_CREATED","SESSION_MEMBER_JOINED","SESSION_MEMBER_LEFT","CONTENT_MIGRATION_APPLIED","AUTHORITY_EPOCH_CHANGED","REACTION_WINDOW_OPENED","REACTION_WINDOW_CLOSED","PRONE_APPLIED","PRONE_REMOVED" ] as const;
export type GameEventType = typeof GAME_EVENT_TYPES[number];
export type GameEvent = { readonly [K in GameEventType]: DomainEvent<K, EventPayloads[K]> }[GameEventType];
export function assertNeverEvent(value: never): never { throw new Error("Unhandled game event: " + String(value)); }

/** A branch fork points to immutable history on its source branch. */
export interface BranchFork { readonly newBranchId: BranchId; readonly sourceBranchId: BranchId; readonly sourceSequence: number; readonly createdAt: ISODateTime; }

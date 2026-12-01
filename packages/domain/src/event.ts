import type { BranchId, CampaignId, CommandId, EventId, PlayerId } from "./ids";
import type { ISODateTime, JsonValue } from "./model";

/** Broad event envelope retained for transport compatibility; use parseGameEvent at trust boundaries. */
export interface DomainEvent<TType extends string = string, TPayload extends JsonValue = JsonValue> {
  readonly id: EventId; readonly campaignId: CampaignId; readonly branchId: BranchId;
  readonly sequence: number; readonly authorityEpoch: number; readonly commandId?: CommandId;
  readonly actorPlayerId?: PlayerId; readonly type: TType; readonly payload: TPayload;
  readonly causedByEventIds: readonly EventId[]; readonly configRevision: number;
  readonly rulesetVersion: string; readonly committedAt: ISODateTime; readonly schemaVersion: number;
}
type Id = string; type Ids = readonly string[]; type Obj = Readonly<Record<string, JsonValue>>;
export interface EventPayloads {
  DICE_ROLLED: { rollId: Id; purpose: string; formula: string; seedReference: string; faces: readonly number[]; modifiers: readonly JsonValue[]; total: number };
  CHECK_RESOLVED: { actorEntityId: Id; ability: string; skillId?: Id; dc: number; total: number; margin: number; outcome: string; rollId: Id };
  CONTEST_RESOLVED: { initiatorId: Id; defenderId: Id; totals: Obj; winnerId: Id; rollIds: Ids };
  ATTACK_RESOLVED: { attackerId: Id; targetId: Id; abilityId: Id; hit: boolean; critical: boolean; attackTotal: number; targetAC: number; rollId: Id };
  DAMAGE_APPLIED: { sourceId: Id; targetId: Id; packets: readonly JsonValue[]; totalAfterMitigation: number; hpLost: number; tempHpLost: number };
  HEALING_APPLIED: { sourceId: Id; targetId: Id; requestedAmount: number; hpGained: number; tempHpChanged?: number };
  ENTITY_DEFEATED: { entityId: Id; causeEventId: Id; defeatedState: Obj };
  ENTITY_STABILIZED: { entityId: Id; sourceId: Id; method: string };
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
  ITEM_CONSUMED: { entityId: Id; itemId: Id; quantity: number; reason: string };
  ITEM_TRANSFERRED: { fromEntityId: Id; toEntityId: Id; itemId: Id; quantity: number };
  REST_COMPLETED: { entityId: Id; restType: "short" | "long"; elapsedMinutes: number; recoveredResourceIds: Ids };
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
export type GameEventType = keyof EventPayloads;
export type GameEvent = { readonly [K in GameEventType]: DomainEvent<K, EventPayloads[K]> }[GameEventType];
export function assertNeverEvent(value: never): never { throw new Error("Unhandled game event: " + String(value)); }

/** A branch fork points to immutable history on its source branch. */
export interface BranchFork { readonly newBranchId: BranchId; readonly sourceBranchId: BranchId; readonly sourceSequence: number; readonly createdAt: ISODateTime; }

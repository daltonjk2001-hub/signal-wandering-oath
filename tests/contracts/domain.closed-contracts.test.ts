import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseGameCommand, parseGameEvent, GAME_COMMAND_TYPES, GAME_EVENT_TYPES,
  DomainValidationError,
} from "../../packages/domain/src";

const at = "2026-11-30T12:00:00.000Z";
const commandBase = {
  id: "command-closed", campaignId: "campaign-closed", branchId: "branch-closed",
  issuer: { authority: "player" as const, playerId: "player-closed" },
  expectedBranchSequence: 0, authorityEpoch: 1, idempotencyKey: "idem-closed",
  createdAt: at, schemaVersion: 1,
};
const eventBase = {
  id: "event-closed", campaignId: "campaign-closed", branchId: "branch-closed",
  sequence: 1, authorityEpoch: 1, commandId: "command-closed",
  causedByEventIds: [], configRevision: 1, rulesetVersion: "2024.1",
  committedAt: at, schemaVersion: 1,
};

const commands: Record<string, Record<string, unknown>> = {
  SUBMIT_ACTION: { actorEntityId: "entity-a", intent: { action: "inspect" } },
  MOVE: { actorEntityId: "entity-a", destinationZoneId: "zone-b", pathZoneIds: ["zone-a", "zone-b"] },
  ATTACK: { actorEntityId: "entity-a", targetEntityId: "entity-b", abilityId: "ability-1" },
  USE_ABILITY: { actorEntityId: "entity-a", abilityId: "ability-1", targetEntityIds: ["entity-b"] },
  USE_ITEM: { actorEntityId: "entity-a", itemId: "item-1", targetEntityIds: [] },
  REACTION_CHOICE: { actorEntityId: "entity-a", windowId: "window-1", candidateId: "candidate-1", choice: "decline" },
  END_TURN: { actorEntityId: "entity-a", turnId: "turn-1" },
  REST: { actorEntityId: "entity-a", restType: "short", durationMinutes: 60 },
  LEVEL_UP_CHOICE: { actorEntityId: "entity-a", targetLevel: 2, choiceId: "choice-1", selectedValue: "skill-a" },
  OPEN_SCENE: { sceneId: "scene-1" },
  CLOSE_SCENE: { sceneId: "scene-1", outcome: "resolved" },
  START_ENCOUNTER: { encounterId: "encounter-1", participants: [{ entityId: "entity-a", zoneId: "zone-a" }] },
  END_ENCOUNTER: { encounterId: "encounter-1", outcome: "victory" },
  SET_PARTICIPANT_ZONE: { encounterId: "encounter-1", entityId: "entity-a", zoneId: "zone-a" },
  CONFIGURE_CAMPAIGN: { changes: { optionalRule: true }, effectiveAt: "nextScene" },
  UPDATE_PLAYER_EXPERIENCE: { playerId: "player-closed", preferences: { pacing: "normal" } },
  JOIN_SESSION: { playerId: "player-closed", inviteCredential: "secret-token" },
  LEAVE_SESSION: { playerId: "player-closed" },
  CREATE_BRANCH: { sourceBranchId: "branch-closed", sourceSequence: 0, name: "What if" },
  SWITCH_BRANCH: { branchId: "branch-closed" },
  RESOLVE_REACTION_TIMEOUT: { windowId: "window-1", timedOutCandidateIds: [] },
  ADVANCE_ENCOUNTER_SCHEDULER: { encounterId: "encounter-1", schedulerToken: "scheduler-1" },
  APPLY_CONTENT_MIGRATION: { migrationId: "migration-1", fromVersion: "1", toVersion: "2" },
};

const events: Record<string, Record<string, unknown>> = {
  DICE_ROLLED: { rollId: "roll-1", purpose: "attack", formula: "1d20", seedReference: "seed-1", faces: [12], modifiers: [], total: 12 },
  CHECK_RESOLVED: { actorEntityId: "entity-a", ability: "dexterity", dc: 12, total: 15, margin: 3, outcome: "success", rollId: "roll-1" },
  CONTEST_RESOLVED: { initiatorId: "entity-a", defenderId: "entity-b", totals: { initiator: 15, defender: 12 }, winnerId: "entity-a", rollIds: ["roll-1", "roll-2"] },
  ATTACK_RESOLVED: { attackerId: "entity-a", targetId: "entity-b", abilityId: "ability-1", attackType: "melee", hit: true, critical: false, attackTotal: 17, targetAC: 15, rollId: "roll-1" },
  DAMAGE_APPLIED: { sourceId: "entity-a", targetId: "entity-b", packets: [{ damageType: "slashing", amountAfterMitigation: 4 }], totalAfterMitigation: 4, hpLost: 4, tempHpLost: 0, critical: false },
  HEALING_APPLIED: { sourceId: "entity-a", targetId: "entity-b", requestedAmount: 5, hpGained: 5 },
  ENTITY_DEFEATED: { entityId: "entity-b", causeEventId: "event-cause", defeatedState: { state: "unconscious" } },
  ENTITY_STABILIZED: { entityId: "entity-b", sourceId: "entity-a", method: "medicine", resolutionEventId: "event-check" },
  ENTITY_FIRST_AID_APPLIED: { entityId: "entity-b", sourceId: "entity-a", resolutionEventId: "event-check" },
  DEATH_SAVE_RESOLVED: { entityId: "entity-b", rollEventId: "event-roll", d20: 12 },
  RESOURCE_SPENT: { entityId: "entity-a", resourceId: "resource-1", amount: 1, remaining: 2 },
  RESOURCE_RESTORED: { entityId: "entity-a", resourceId: "resource-1", amount: 1, remaining: 3, reason: "rest" },
  ENTITY_MOVED: { encounterId: "encounter-1", entityId: "entity-a", fromZoneId: "zone-a", toZoneId: "zone-b", traversedZoneIds: ["zone-b"] },
  ENGAGEMENT_STARTED: { engagementId: "engagement-1", encounterId: "encounter-1", entityA: "entity-a", entityB: "entity-b", reason: "melee" },
  ENGAGEMENT_ENDED: { engagementId: "engagement-1", encounterId: "encounter-1", reason: "separated" },
  ENCOUNTER_STARTED: { encounterId: "encounter-1", participantIds: ["entity-a"], initiativeOrder: ["entity-a"], round: 1 },
  TURN_STARTED: { encounterId: "encounter-1", actorId: "entity-a", turnId: "turn-1", round: 1 },
  TURN_ENDED: { encounterId: "encounter-1", actorId: "entity-a", turnId: "turn-1", round: 1 },
  ENCOUNTER_ENDED: { encounterId: "encounter-1", outcome: "victory" },
  CONDITION_APPLIED: { conditionInstance: { id: "condition-1", type: "prone" } },
  CONDITION_SUPPRESSED: { conditionId: "condition-1", suppressorId: "effect-1", reason: "immunity" },
  CONDITION_REACTIVATED: { conditionId: "condition-1", reason: "immunity-ended" },
  CONDITION_EXPIRED: { conditionId: "condition-1", reason: "duration-ended" },
  CONDITION_REMOVED: { conditionId: "condition-1", removerId: "entity-a", reason: "cured" },
  CONCENTRATION_STARTED: { entityId: "entity-a", concentrationId: "concentration-1", effectId: "effect-1" },
  CONCENTRATION_BROKEN: { entityId: "entity-a", concentrationId: "concentration-1", reason: "failed-save" },
  ITEM_GRANTED: { entityId: "entity-a", itemId: "item-1", quantity: 1, sourceId: "entity-b" },
  ITEM_CONSUMED: { entityId: "entity-a", itemId: "item-1", quantity: 1, reason: "used" },
  ITEM_TRANSFERRED: { fromEntityId: "entity-a", toEntityId: "entity-b", itemId: "item-1", quantity: 1 },
  REST_COMPLETED: { entityId: "entity-a", restType: "short", elapsedMinutes: 60, recoveredResourceIds: [] },
  LEVEL_UP_APPLIED: { entityId: "entity-a", fromLevel: 1, toLevel: 2, selectedChoices: ["feat-1"] },
  CAMPAIGN_CONFIG_CHANGED: { previousRevision: 1, configRevision: 2, changes: { optionalRule: true }, effectiveAt: "nextScene" },
  PLAYER_EXPERIENCE_UPDATED: { playerId: "player-closed", preferences: { pacing: "normal" } },
  SCENE_OPENED: { sceneId: "scene-1" },
  SCENE_CLOSED: { sceneId: "scene-1", outcome: "resolved" },
  BRANCH_CREATED: { branchId: "branch-new", sourceBranchId: "branch-closed", sourceSequence: 0 },
  SESSION_MEMBER_JOINED: { playerId: "player-closed", membershipRole: "player" },
  SESSION_MEMBER_LEFT: { playerId: "player-closed", reason: "left" },
  CONTENT_MIGRATION_APPLIED: { migrationId: "migration-1", fromVersion: "1", toVersion: "2", affectedRecordIds: [] },
  AUTHORITY_EPOCH_CHANGED: { previousEpoch: 1, newEpoch: 2, checkpointSequence: 0, newAuthorityId: "authority-2" },
  REACTION_WINDOW_OPENED: { windowId: "window-1", triggerEventId: "event-trigger", eligibleCandidateIds: ["entity-a"], deadline: at, resolutionPolicy: "first-valid" },
  REACTION_WINDOW_CLOSED: { windowId: "window-1", resolutionOrder: ["entity-a"], declinedCandidateIds: [], timedOutCandidateIds: [] },
  PRONE_APPLIED: { entityId: "entity-b", sourceId: "entity-a", reason: "condition effect" },
  PRONE_REMOVED: { entityId: "entity-b", sourceId: "entity-a", reason: "stood up" },
  ITEM_HELD: { entityId: "entity-b", itemId: "sword", quantity: 1 },
  ITEM_DROPPED: { entityId: "entity-b", itemId: "sword", quantity: 1, zoneId: "zone-1", reason: "voluntary drop" },
};

test("fixture coverage exactly matches the closed command and event unions", () => {
  assert.deepEqual(Object.keys(commands).sort(), [...GAME_COMMAND_TYPES].sort());
  assert.deepEqual(Object.keys(events).sort(), [...GAME_EVENT_TYPES].sort());
  assert.equal(GAME_COMMAND_TYPES.length, 23);
  assert.equal(GAME_EVENT_TYPES.length, 46);
});

test("every command variant accepts its valid payload and rejects missing/unknown fields", () => {
  for (const [type, payload] of Object.entries(commands)) {
    assert.doesNotThrow(() => parseGameCommand({
      ...commandBase, type, payload,
      issuer: ["RESOLVE_REACTION_TIMEOUT", "ADVANCE_ENCOUNTER_SCHEDULER", "APPLY_CONTENT_MIGRATION"].includes(type)
        ? { authority: "system" } : ["JOIN_SESSION", "LEAVE_SESSION", "CREATE_BRANCH", "SWITCH_BRANCH", "CONFIGURE_CAMPAIGN", "SET_PARTICIPANT_ZONE"].includes(type)
          ? { authority: "host" } : commandBase.issuer,
    }), type);
    const first = Object.keys(payload)[0]!;
    const missing = { ...payload };
    delete missing[first];
    assert.throws(() => parseGameCommand({ ...commandBase, type, payload: missing }), DomainValidationError, type + " missing " + first);
    assert.throws(() => parseGameCommand({ ...commandBase, type, payload: { ...payload, unexpectedField: true } }), DomainValidationError, type + " unknown field");
  }
});

test("every event variant accepts its valid payload and rejects missing/unknown fields", () => {
  for (const [type, payload] of Object.entries(events)) {
    assert.doesNotThrow(() => parseGameEvent({ ...eventBase, type, payload }), type);
    const first = Object.keys(payload)[0]!;
    const missing = { ...payload };
    delete missing[first];
    assert.throws(() => parseGameEvent({ ...eventBase, type, payload: missing }), DomainValidationError, type + " missing " + first);
    assert.throws(() => parseGameEvent({ ...eventBase, type, payload: { ...payload, unexpectedField: true } }), DomainValidationError, type + " unknown field");
  }
});

test("optional fields are accepted only on their declared variants", () => {
  assert.doesNotThrow(() => parseGameCommand({ ...commandBase, type: "ATTACK", payload: { ...commands.ATTACK } }));
  assert.throws(() => parseGameCommand({ ...commandBase, type: "MOVE", payload: { ...commands.MOVE, mode: "ranged" } }), DomainValidationError);
  assert.doesNotThrow(() => parseGameEvent({ ...eventBase, type: "CHECK_RESOLVED", payload: { ...events.CHECK_RESOLVED, skillId: "skill-1" } }));
  assert.throws(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: { ...events.DAMAGE_APPLIED, skillId: "skill-1" } }), DomainValidationError);
});

test("unknown command and event discriminants fail closed", () => {
  assert.throws(() => parseGameCommand({ ...commandBase, type: "PATCH_STATE", payload: {} }), (e: unknown) => e instanceof DomainValidationError && e.issues[0]?.code === "UNKNOWN_COMMAND");
  assert.throws(() => parseGameEvent({ ...eventBase, type: "STATE_PATCHED", payload: {} }), (e: unknown) => e instanceof DomainValidationError && e.issues[0]?.code === "UNKNOWN_EVENT");
});

test("untrusted envelopes reject inherited fields and non-plain JSON objects", () => {
  const inheritedPayload = Object.create({ actorEntityId: "entity-a" }) as Record<string, unknown>;
  inheritedPayload.intent = { action: "inspect" };
  assert.throws(() => parseGameCommand({ ...commandBase, type: "SUBMIT_ACTION", payload: inheritedPayload }), DomainValidationError);
  assert.throws(() => parseGameCommand({ ...commandBase, type: "SUBMIT_ACTION", payload: { actorEntityId: "entity-a", intent: new Date(at) } }), DomainValidationError);
});

test("damage and healing payloads enforce typed, internally consistent amounts", () => {
  const damage = events.DAMAGE_APPLIED!;
  assert.doesNotThrow(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: damage }));
  assert.throws(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: {
    ...damage, packets: [{ damageType: "slashing", amountAfterMitigation: -1 }],
  } }), DomainValidationError);
  assert.throws(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: {
    ...damage, packets: [{ damageType: "slashing", amountAfterMitigation: 3 }],
  } }), DomainValidationError);
  assert.throws(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: {
    ...damage, packets: [{ damageType: "slashing", amountAfterMitigation: 4, unexpected: true }],
  } }), DomainValidationError);
  assert.doesNotThrow(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: {
    ...damage, zeroHpOutcome: "unconscious",
  } }));
  assert.doesNotThrow(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: {
    ...damage, zeroHpOutcome: "dead", zeroHpReason: "massive-damage",
  } }));
  assert.throws(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: {
    ...damage, zeroHpOutcome: "dead",
  } }), DomainValidationError);
  assert.throws(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: {
    ...damage, zeroHpOutcome: "unconscious", zeroHpReason: "massive-damage",
  } }), DomainValidationError);
  const { critical: _critical, ...missingCritical } = damage;
  assert.throws(() => parseGameEvent({ ...eventBase, type: "DAMAGE_APPLIED", payload: missingCritical }), DomainValidationError);
  const healing = events.HEALING_APPLIED!;
  assert.doesNotThrow(() => parseGameEvent({ ...eventBase, type: "HEALING_APPLIED", payload: healing }));
  assert.throws(() => parseGameEvent({ ...eventBase, type: "HEALING_APPLIED", payload: {
    ...healing, hpGained: 6,
  } }), DomainValidationError);
  assert.throws(() => parseGameEvent({ ...eventBase, type: "HEALING_APPLIED", payload: {
    ...healing, tempHpChanged: 2,
  } }), DomainValidationError);
});

import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  asBranchId, asCampaignId, asEventId, asRulesProfileId,
  assertReducerEventEnvelope, createInitialCampaignProjection, ReducerError,
  type CampaignProjection, type GameEvent,
} from "../../packages/domain/src";

const campaignId = asCampaignId("campaign-guards");
const branchId = asBranchId("branch-guards");
const eventId = asEventId("event-guards");
const at = "2026-11-30T12:00:00.000Z";

function state(): CampaignProjection {
  return createInitialCampaignProjection({
    campaign: {
      id: campaignId, name: "Guard Test",
      rules: { profileId: asRulesProfileId("rules-2024"), profileVersion: "2024.1", dials: {} },
      contentPacks: [], worldIds: [], adventureIds: [], entityIds: [], branchIds: [branchId],
      createdAt: at, updatedAt: at, schemaVersion: 1,
    },
    worlds: [], adventures: [], locations: [], zones: [], scenes: [], encounters: [], entities: [],
    branches: [{ id: branchId, campaignId, name: "main", headSequence: 5, createdAt: at, schemaVersion: 1 }],
    checkpoint: { branchId, sequence: 5, authorityEpoch: 2, configRevision: 3, rulesetVersion: "2024.1" },
  });
}

function diceEvent(overrides: Partial<GameEvent> = {}): GameEvent {
  return {
    id: eventId, campaignId, branchId, sequence: 6, authorityEpoch: 2,
    type: "DICE_ROLLED",
    payload: { rollId: "roll-1", purpose: "test", formula: "1d20", seedReference: "seed-1", faces: [12], modifiers: [], total: 12 },
    causedByEventIds: [], configRevision: 3, rulesetVersion: "2024.1",
    committedAt: at, schemaVersion: 1,
    ...overrides,
  } as GameEvent;
}

function expectCode(fn: () => void, code: string): void {
  assert.throws(fn, (error: unknown) => error instanceof ReducerError && error.code === code);
}

test("accepts the next compatible event without mutating projection", () => {
  const current = state();
  assertReducerEventEnvelope(current, diceEvent());
  assert.equal(current.headSequence, 5);
  assert.deepEqual(Object.keys(current.appliedEventIds), []);
});

test("rejects campaign and branch mismatches", () => {
  const current = state();
  expectCode(() => assertReducerEventEnvelope(current, diceEvent({ campaignId: asCampaignId("other") })), "CAMPAIGN_MISMATCH");
  expectCode(() => assertReducerEventEnvelope(current, diceEvent({ branchId: asBranchId("other") })), "BRANCH_MISMATCH");
});

test("rejects sequence gaps and previously applied event identities", () => {
  const current = state();
  expectCode(() => assertReducerEventEnvelope(current, diceEvent({ sequence: 7 })), "SEQUENCE_GAP");
  const withApplied = { ...current, appliedEventIds: { [eventId]: true as const } };
  expectCode(() => assertReducerEventEnvelope(withApplied, diceEvent()), "DUPLICATE_EVENT");
});

test("rejects stale authority epochs and validates the explicit epoch transition", () => {
  const current = state();
  expectCode(() => assertReducerEventEnvelope(current, diceEvent({ authorityEpoch: 1 })), "AUTHORITY_EPOCH_MISMATCH");
  const transition = {
    ...diceEvent(),
    type: "AUTHORITY_EPOCH_CHANGED",
    authorityEpoch: 3,
    payload: { previousEpoch: 2, newEpoch: 3, checkpointSequence: 5, newAuthorityId: "authority-3" },
  } as GameEvent;
  assert.doesNotThrow(() => assertReducerEventEnvelope(current, transition));
  const invalid = { ...transition, payload: { ...transition.payload, previousEpoch: 1 } } as GameEvent;
  expectCode(() => assertReducerEventEnvelope(current, invalid), "AUTHORITY_EPOCH_MISMATCH");
});

test("validates ordinary and transition configuration revisions", () => {
  const current = state();
  expectCode(() => assertReducerEventEnvelope(current, diceEvent({ configRevision: 2 })), "CONFIG_REVISION_MISMATCH");
  const change = {
    ...diceEvent(),
    type: "CAMPAIGN_CONFIG_CHANGED",
    configRevision: 4,
    payload: { previousRevision: 3, configRevision: 4, changes: {}, effectiveAt: at },
  } as GameEvent;
  assert.doesNotThrow(() => assertReducerEventEnvelope(current, change));
  expectCode(() => assertReducerEventEnvelope(current, { ...change, configRevision: 5 } as GameEvent), "CONFIG_REVISION_MISMATCH");
});

test("validates ruleset compatibility and explicit migration target", () => {
  const current = state();
  expectCode(() => assertReducerEventEnvelope(current, diceEvent({ rulesetVersion: "2025.1" })), "RULESET_VERSION_MISMATCH");
  const migration = {
    ...diceEvent(),
    type: "CONTENT_MIGRATION_APPLIED",
    rulesetVersion: "2025.1",
    payload: { migrationId: "migration-1", fromVersion: "2024.1", toVersion: "2025.1", affectedRecordIds: [] },
  } as GameEvent;
  assert.doesNotThrow(() => assertReducerEventEnvelope(current, migration));
  expectCode(() => assertReducerEventEnvelope(current, { ...migration, rulesetVersion: "2026.1" } as GameEvent), "RULESET_VERSION_MISMATCH");
});

test("ReducerError exposes stable code and frozen safe context", () => {
  const current = state();
  try {
    assertReducerEventEnvelope(current, diceEvent({ sequence: 9 }));
    assert.fail("expected reducer error");
  } catch (error) {
    assert.ok(error instanceof ReducerError);
    assert.equal(error.code, "SEQUENCE_GAP");
    assert.equal(Object.isFrozen(error.context), true);
    assert.equal(error.context.expected, 6);
    assert.equal(error.context.actual, 9);
  }
});

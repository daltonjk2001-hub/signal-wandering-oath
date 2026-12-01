import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  asBranchId, asCampaignId, asEventId, asRulesProfileId,
  createInitialCampaignProjection, GAME_EVENT_TYPES, reduceEvent, reduceEvents,
  type CampaignProjection, type GameEvent,
} from "../../packages/domain/src";

const campaignId = asCampaignId("campaign-single-reducer");
const branchId = asBranchId("branch-single-reducer");
const at = "2026-11-30T12:00:00.000Z";

function initial(): CampaignProjection {
  return createInitialCampaignProjection({
    campaign: {
      id: campaignId, name: "Reducer Test",
      rules: { profileId: asRulesProfileId("rules-2024"), profileVersion: "2024.1", dials: {} },
      contentPacks: [], worldIds: [], adventureIds: [], entityIds: [], branchIds: [branchId],
      createdAt: at, updatedAt: at, schemaVersion: 1,
    },
    worlds: [], adventures: [], locations: [], zones: [], scenes: [], encounters: [], entities: [],
    branches: [{ id: branchId, campaignId, name: "main", headSequence: 100, createdAt: at, schemaVersion: 1 }],
    checkpoint: { branchId, sequence: 0, authorityEpoch: 1, configRevision: 1, rulesetVersion: "2024.1" },
  });
}

function event(type: GameEvent["type"], sequence = 1): GameEvent {
  let payload: Record<string, unknown> = {};
  let authorityEpoch = 1;
  let configRevision = 1;
  let rulesetVersion = "2024.1";
  if (type === "AUTHORITY_EPOCH_CHANGED") {
    authorityEpoch = 2;
    payload = { previousEpoch: 1, newEpoch: 2, checkpointSequence: 0, newAuthorityId: "authority-2" };
  } else if (type === "CAMPAIGN_CONFIG_CHANGED") {
    configRevision = 2;
    payload = { previousRevision: 1, configRevision: 2, changes: {}, effectiveAt: at };
  } else if (type === "CONTENT_MIGRATION_APPLIED") {
    rulesetVersion = "2025.1";
    payload = { migrationId: "migration-1", fromVersion: "2024.1", toVersion: "2025.1", affectedRecordIds: [] };
  }
  return {
    id: asEventId("event-" + type), campaignId, branchId, sequence, authorityEpoch,
    type, payload, causedByEventIds: [], configRevision, rulesetVersion,
    committedAt: at, schemaVersion: 1,
  } as unknown as GameEvent;
}

test("single-event reducer has an explicit handler for every closed event variant", () => {
  assert.equal(GAME_EVENT_TYPES.length, 40);
  for (const [index, type] of GAME_EVENT_TYPES.entries()) {
    const current = initial();
    const committed = event(type);
    const next = reduceEvent(current, committed);
    assert.equal(next.headSequence, 1, type);
    assert.equal(next.appliedEventIds[committed.id], true, type);
    assert.notEqual(next, current, type);
    assert.equal(current.headSequence, 0, type);
    const slices = Object.values(next.runtime);
    assert.equal(slices.reduce((sum, slice) => sum + Object.keys(slice).length, 0), 1, type);
    assert.equal(index >= 0, true);
  }
});

test("single-event reducer is deterministic and preserves prior projection", () => {
  const current = initial();
  const committed = event("DICE_ROLLED");
  const first = reduceEvent(current, committed);
  const second = reduceEvent(current, committed);
  assert.deepEqual(first, second);
  assert.deepEqual(Object.keys(current.appliedEventIds), []);
  assert.deepEqual(Object.keys(current.runtime.resolutionFacts), []);
});

test("single-event reducer rejects replaying an already applied event", () => {
  const current = initial();
  const committed = event("DICE_ROLLED");
  const next = reduceEvent(current, committed);
  assert.throws(() => reduceEvent(next, committed), /already been applied/);
});

test("authority, configuration, and ruleset transition metadata advances only on its event", () => {
  const current = initial();
  const authority = reduceEvent(current, event("AUTHORITY_EPOCH_CHANGED"));
  assert.equal(authority.authorityEpoch, 2);
  const config = reduceEvent(current, event("CAMPAIGN_CONFIG_CHANGED"));
  assert.equal(config.configRevision, 2);
  const migration = reduceEvent(current, event("CONTENT_MIGRATION_APPLIED"));
  assert.equal(migration.rulesetVersion, "2025.1");
});


test("batch reducer applies events in supplied sequence order", () => {
  const current = initial();
  const first = event("DICE_ROLLED", 1);
  const second = event("CHECK_RESOLVED", 2);
  const next = reduceEvents(current, [first, second]);
  assert.equal(next.headSequence, 2);
  assert.equal(next.appliedEventIds[first.id], true);
  assert.equal(next.appliedEventIds[second.id], true);
  assert.equal(Object.keys(next.runtime.resolutionFacts).length, 2);
  assert.equal(current.headSequence, 0);
});

test("batch reducer returns the original projection for an empty batch", () => {
  const current = initial();
  assert.equal(reduceEvents(current, []), current);
});

test("batch reducer is fail-fast and never exposes a partially reduced projection", () => {
  const current = initial();
  const first = event("DICE_ROLLED", 1);
  const invalidSecond = event("CHECK_RESOLVED", 3);
  assert.throws(() => reduceEvents(current, [first, invalidSecond]), /sequence is not contiguous/);
  assert.equal(current.headSequence, 0);
  assert.deepEqual(Object.keys(current.appliedEventIds), []);
  assert.deepEqual(Object.keys(current.runtime.resolutionFacts), []);
});

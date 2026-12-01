import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  asBranchId, asCampaignId, asRulesProfileId,
  createInitialCampaignProjection, type CampaignProjectionSeed,
} from "../../packages/domain/src";

const campaignId = asCampaignId("campaign-projection");
const branchId = asBranchId("branch-projection");
const at = "2026-11-30T12:00:00.000Z";

function seed(): CampaignProjectionSeed {
  return {
    campaign: {
      id: campaignId,
      name: "Projection Test",
      rules: { profileId: asRulesProfileId("rules-2024"), profileVersion: "2024.1", dials: {} },
      contentPacks: [],
      worldIds: [],
      adventureIds: [],
      entityIds: [],
      branchIds: [branchId],
      createdAt: at,
      updatedAt: at,
      schemaVersion: 1,
    },
    worlds: [],
    adventures: [],
    locations: [],
    zones: [],
    scenes: [],
    encounters: [],
    entities: [],
    branches: [{
      id: branchId, campaignId, name: "main", headSequence: 12, createdAt: at, schemaVersion: 1,
    }],
    checkpoint: {
      branchId, sequence: 8, authorityEpoch: 1, configRevision: 1, rulesetVersion: "2024.1",
    },
  };
}

test("initial projection uses the explicit checkpoint, not the branch head", () => {
  const projection = createInitialCampaignProjection(seed());
  assert.equal(projection.campaignId, campaignId);
  assert.equal(projection.branchId, branchId);
  assert.equal(projection.headSequence, 8);
  assert.equal(projection.branches[branchId]?.headSequence, 12);
  assert.equal(projection.authorityEpoch, 1);
  assert.equal(projection.configRevision, 1);
  assert.equal(projection.rulesetVersion, "2024.1");
});

test("initial projection creates every named runtime fact index empty", () => {
  const runtime = createInitialCampaignProjection(seed()).runtime;
  for (const slice of [
    runtime.resolutionFacts, runtime.combatFacts, runtime.resourceFacts,
    runtime.encounterFacts, runtime.inventoryFacts, runtime.progressionFacts,
    runtime.sessionFacts, runtime.configurationFacts, runtime.authorityFacts,
  ]) assert.deepEqual(Object.keys(slice), []);
});

test("projection and nested canonical records are copied and deeply frozen", () => {
  const input = seed();
  const projection = createInitialCampaignProjection(input);
  assert.notEqual(projection.campaign, input.campaign);
  assert.notEqual(projection.campaign.worldIds, input.campaign.worldIds);
  assert.equal(Object.isFrozen(projection), true);
  assert.equal(Object.isFrozen(projection.campaign), true);
  assert.equal(Object.isFrozen(projection.campaign.rules), true);
  assert.equal(Object.isFrozen(projection.campaign.worldIds), true);
  assert.equal(Object.isFrozen(projection.worlds), true);
  assert.equal(Object.isFrozen(projection.runtime), true);
  assert.equal(Object.isFrozen(projection.runtime.resolutionFacts), true);
  assert.equal(Object.isFrozen(input.campaign), false);
});

test("factory rejects a checkpoint beyond branch head", () => {
  const input = seed();
  const invalid = { ...input, checkpoint: { ...input.checkpoint, sequence: 13 } };
  assert.throws(() => createInitialCampaignProjection(invalid), /cannot exceed branch head/);
});

test("factory rejects campaign indexes that do not exactly match supplied records", () => {
  const input = seed();
  const invalid = {
    ...input,
    campaign: { ...input.campaign, worldIds: ["missing-world" as never] },
  };
  assert.throws(() => createInitialCampaignProjection(invalid), /worldIds/);
});

test("factory rejects duplicate branch identities", () => {
  const input = seed();
  const branch = input.branches[0]!;
  const invalid = { ...input, branches: [branch, { ...branch, name: "duplicate" }] };
  assert.throws(() => createInitialCampaignProjection(invalid), /duplicate id/);
});

function seedWithCombatant(): CampaignProjectionSeed {
  const base = seed();
  const entity = {
    identity: { id: "combatant-1" as never, campaignId, name: "Combatant", kind: "creature" as const, tags: [], visibility: "party" as const, createdAt: at, updatedAt: at },
    profile: { id: "creature-profile-1" as never, entityId: "combatant-1" as never, data: {}, schemaVersion: 1 },
  };
  return {
    ...base,
    campaign: { ...base.campaign, entityIds: ["combatant-1" as never] },
    entities: [entity],
    combatantHealth: [{ entityId: "combatant-1" as never, maximumHitPoints: 12, currentHitPoints: 9, temporaryHitPoints: 2, zeroHpPolicy: "death-saves", lifecycle: { state: "active" } }],
  };
}

test("projection seeds validated immutable combatant health state", () => {
  const input = seedWithCombatant();
  const projection = createInitialCampaignProjection(input);
  const health = projection.runtime.combatantHealth["combatant-1"];
  assert.equal(health?.entityId, "combatant-1");
  assert.equal(health?.maximumHitPoints, 12);
  assert.equal(health?.currentHitPoints, 9);
  assert.equal(health?.temporaryHitPoints, 2);
  assert.ok(Object.isFrozen(projection.runtime.combatantHealth));
  assert.ok(Object.isFrozen(health));
  assert.notEqual(health, input.combatantHealth?.[0]);
});

test("projection rejects unknown, duplicate, and invalid combat health baselines", () => {
  const input = seedWithCombatant();
  assert.throws(() => createInitialCampaignProjection({
    ...input, combatantHealth: [{ ...input.combatantHealth![0]!, entityId: "missing" as never }],
  }), /unknown entity/);
  assert.throws(() => createInitialCampaignProjection({
    ...input, combatantHealth: [input.combatantHealth![0]!, input.combatantHealth![0]!],
  }), /duplicate combat health baseline/);
  assert.throws(() => createInitialCampaignProjection({
    ...input, combatantHealth: [{ ...input.combatantHealth![0]!, currentHitPoints: 13 }],
  }), /current hit points/);
  assert.throws(() => createInitialCampaignProjection({
    ...input, combatantHealth: [{ ...input.combatantHealth![0]!, maximumHitPoints: 0 }],
  }), /maximum hit points/);
  assert.throws(() => createInitialCampaignProjection({
    ...input, combatantHealth: [{ ...input.combatantHealth![0]!, temporaryHitPoints: -1 }],
  }), /temporary hit points/);
});

test("projection rejects lifecycle states that contradict the zero HP policy", () => {
  const input = seedWithCombatant();
  const baseline = input.combatantHealth![0]!;
  assert.throws(() => createInitialCampaignProjection({
    ...input,
    combatantHealth: [{ ...baseline, currentHitPoints: 0, lifecycle: { state: "active" } }],
  }), /active combatant must have positive HP/);
  assert.throws(() => createInitialCampaignProjection({
    ...input,
    combatantHealth: [{ ...baseline, zeroHpPolicy: "dies-at-zero", currentHitPoints: 0, lifecycle: { state: "unconscious", deathSaveSuccesses: 0, deathSaveFailures: 0 } }],
  }), /dies-at-zero combatant at 0 HP must be dead/);
  assert.throws(() => createInitialCampaignProjection({
    ...input,
    combatantHealth: [{ ...baseline, currentHitPoints: 0, lifecycle: { state: "unconscious", deathSaveSuccesses: 3, deathSaveFailures: 0 } }],
  }), /death-save successes/);
});

test("projection validates the distinct nonlethal knocked-out checkpoint state", () => {
  const input = seedWithCombatant();
  const baseline = input.combatantHealth![0]!;
  const valid = createInitialCampaignProjection({
    ...input,
    combatantHealth: [{ ...baseline, currentHitPoints: 1, lifecycle: { state: "knocked-out", shortRestStartedAtEventId: "knockout-event" as never } }],
  });
  assert.equal(valid.runtime.combatantHealth["combatant-1"]?.lifecycle.state, "knocked-out");
  assert.throws(() => createInitialCampaignProjection({
    ...input,
    combatantHealth: [{ ...baseline, currentHitPoints: 0, lifecycle: { state: "knocked-out", shortRestStartedAtEventId: "knockout-event" as never } }],
  }), /knocked-out combatant must have 1 HP/);
});

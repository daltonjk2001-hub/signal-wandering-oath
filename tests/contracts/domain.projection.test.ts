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
  assert.throws(() => createInitialCampaignProjection(invalid), /worldIds parent index/);
});

test("factory rejects duplicate branch identities", () => {
  const input = seed();
  const branch = input.branches[0]!;
  const invalid = { ...input, branches: [branch, { ...branch, name: "duplicate" }] };
  assert.throws(() => createInitialCampaignProjection(invalid), /duplicate id/);
});

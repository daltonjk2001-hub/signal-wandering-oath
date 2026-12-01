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

function initial(atZero = false): CampaignProjection {
  return createInitialCampaignProjection({
    campaign: {
      id: campaignId, name: "Reducer Test",
      rules: { profileId: asRulesProfileId("rules-2024"), profileVersion: "2024.1", dials: {} },
      contentPacks: [], worldIds: [], adventureIds: [], entityIds: ["entity-a" as never, "entity-b" as never], branchIds: [branchId],
      createdAt: at, updatedAt: at, schemaVersion: 1,
    },
    worlds: [], adventures: [], locations: [], zones: [], scenes: [], encounters: [], entities: [
      { identity: { id: "entity-a" as never, campaignId, name: "Source", kind: "character", tags: [], visibility: "party", createdAt: at, updatedAt: at }, profile: { id: "profile-a" as never, entityId: "entity-a" as never, characterRole: "player-character", playerId: "player-a" as never, data: {}, schemaVersion: 1 } },
      { identity: { id: "entity-b" as never, campaignId, name: "Target", kind: "creature", tags: [], visibility: "party", createdAt: at, updatedAt: at }, profile: { id: "profile-b" as never, entityId: "entity-b" as never, data: {}, schemaVersion: 1 } },
    ],
    combatantHealth: [{ entityId: "entity-b" as never, maximumHitPoints: 10, currentHitPoints: atZero ? 0 : 6, temporaryHitPoints: atZero ? 0 : 2, zeroHpPolicy: "death-saves", lifecycle: atZero ? { state: "unconscious", deathSaveSuccesses: 0, deathSaveFailures: 0 } : { state: "active" } }],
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
  } else if (type === "DAMAGE_APPLIED") {
    payload = { sourceId: "entity-a", targetId: "entity-b", packets: [{ damageType: "slashing", amountAfterMitigation: 4 }], totalAfterMitigation: 4, hpLost: 2, tempHpLost: 2, critical: false };
  } else if (type === "ENTITY_STABILIZED") {
    payload = { entityId: "entity-b", sourceId: "entity-a", method: "medicine", resolutionEventId: "event-CHECK_RESOLVED" };
  } else if (type === "DEATH_SAVE_RESOLVED") {
    payload = { entityId: "entity-b", rollEventId: "event-DICE_ROLLED", d20: 12 };
  } else if (type === "HEALING_APPLIED") {
    payload = { sourceId: "entity-a", targetId: "entity-b", requestedAmount: 5, hpGained: 4 };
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
  assert.equal(GAME_EVENT_TYPES.length, 41);
  for (const [index, type] of GAME_EVENT_TYPES.entries()) {
    let current = initial();
    let committed = event(type);
    if (type === "DEATH_SAVE_RESOLVED") {
      current = initial(true);
      const roll = { ...event("DICE_ROLLED"), payload: { rollId: "roll-death", purpose: "death-save", formula: "1d20", seedReference: "seed", faces: [12], modifiers: [], total: 12 } } as GameEvent;
      current = reduceEvent(current, roll);
      committed = { ...committed, sequence: 2, payload: { entityId: "entity-b", rollEventId: roll.id, d20: 12 } } as GameEvent;
    } else if (type === "ENTITY_STABILIZED") {
      current = initial(true);
      const check = { ...event("CHECK_RESOLVED"), payload: { actorEntityId: "entity-a", targetEntityId: "entity-b", ability: "wisdom", dc: 10, total: 12, margin: 2, outcome: "success", rollId: "roll-medicine" } } as GameEvent;
      current = reduceEvent(current, check);
      committed = { ...committed, sequence: 2, payload: { entityId: "entity-b", sourceId: "entity-a", method: "medicine", resolutionEventId: check.id } } as GameEvent;
    }
    const next = reduceEvent(current, committed);
    assert.equal(next.headSequence, committed.sequence, type);
    assert.equal(next.appliedEventIds[committed.id], true, type);
    assert.notEqual(next, current, type);
    assert.equal(current.headSequence, type === "DEATH_SAVE_RESOLVED" || type === "ENTITY_STABILIZED" ? 1 : 0, type);
    const slices = Object.entries(next.runtime).filter(([name]) => name !== "combatantHealth").map(([, slice]) => slice as Readonly<Record<string, unknown>>);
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


test("reducer stores a deep-frozen copy of event facts, not caller-owned payload objects", () => {
  const current = initial();
  const faces = [4, 6];
  const source = {
    ...event("DICE_ROLLED"),
    payload: {
      rollId: "roll-1", purpose: "test", formula: "2d6", seedReference: "seed-1",
      faces, modifiers: [{ value: 1 }], total: 11,
    },
  } as unknown as GameEvent;
  const next = reduceEvent(current, source);
  const stored = next.runtime.resolutionFacts[source.id];
  assert.ok(stored);
  assert.ok(Object.isFrozen(stored));
  const storedPayload = stored.payload as unknown as { readonly faces: readonly number[]; readonly total: number };
  assert.ok(Object.isFrozen(storedPayload));
  assert.ok(Object.isFrozen(storedPayload.faces));
  faces[0] = 99;
  (source.payload as unknown as { total: number }).total = -1;
  assert.deepEqual(storedPayload.faces, [4, 6]);
  assert.equal(storedPayload.total, 11);
});

test("reducer rejects adversarial envelope mismatches before producing a projection", () => {
  const current = initial();
  const valid = event("DICE_ROLLED");
  assert.throws(() => reduceEvent(current, { ...valid, campaignId: asCampaignId("other-campaign") } as GameEvent), /another campaign/);
  assert.throws(() => reduceEvent(current, { ...valid, branchId: asBranchId("other-branch") } as GameEvent), /another branch/);
  assert.throws(() => reduceEvent(current, { ...valid, sequence: 2 } as GameEvent), /sequence is not contiguous/);
  assert.throws(() => reduceEvent(current, { ...valid, authorityEpoch: 2 } as GameEvent), /authority epoch/);
  assert.throws(() => reduceEvent(current, { ...valid, configRevision: 2 } as GameEvent), /configuration revision/);
  assert.throws(() => reduceEvent(current, { ...valid, rulesetVersion: "other-rules" } as GameEvent), /ruleset version/);
  assert.equal(current.headSequence, 0);
  assert.deepEqual(Object.keys(current.appliedEventIds), []);
});

test("replay in one pass equals checkpoint-prefix plus tail replay", () => {
  const genesis = initial();
  const history = [
    event("DICE_ROLLED", 1),
    event("CHECK_RESOLVED", 2),
    event("SCENE_OPENED", 3),
    event("CAMPAIGN_CONFIG_CHANGED", 4),
  ];
  const fullReplay = reduceEvents(genesis, history);
  const checkpoint = reduceEvents(genesis, history.slice(0, 2));
  const resumedReplay = reduceEvents(checkpoint, history.slice(2));
  assert.deepEqual(resumedReplay, fullReplay);
});

test("failed reduction leaves existing nested projection records and fact indexes unchanged", () => {
  const genesis = initial();
  const first = reduceEvent(genesis, event("DICE_ROLLED"));
  const priorFact = first.runtime.resolutionFacts["event-DICE_ROLLED"];
  assert.ok(priorFact);
  assert.throws(() => reduceEvent(first, event("CHECK_RESOLVED", 3)), /sequence is not contiguous/);
  assert.equal(first.headSequence, 1);
  assert.equal(first.runtime.resolutionFacts["event-DICE_ROLLED"], priorFact);
  assert.deepEqual(Object.keys(first.appliedEventIds), ["event-DICE_ROLLED"]);
});


test("every event handler rejects an invalid sequence without changing its projection", () => {
  for (const type of GAME_EVENT_TYPES) {
    const current = initial();
    const committed = event(type, 2);
    assert.throws(
      () => reduceEvent(current, committed),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /sequence is not contiguous/);
        return true;
      },
      type,
    );
    assert.equal(current.headSequence, 0, type);
    assert.deepEqual(Object.keys(current.appliedEventIds), [], type);
    assert.equal(
      Object.entries(current.runtime).filter(([name]) => name !== "combatantHealth").reduce((count, [, slice]) => count + Object.keys(slice).length, 0),
      0,
      type,
    );
  }
});

test("every event handler rejects an event from a different campaign and branch", () => {
  for (const type of GAME_EVENT_TYPES) {
    const current = initial();
    const committed = event(type);
    assert.throws(
      () => reduceEvent(current, { ...committed, campaignId: asCampaignId("foreign-campaign") } as GameEvent),
      /another campaign/,
      type,
    );
    assert.throws(
      () => reduceEvent(current, { ...committed, branchId: asBranchId("foreign-branch") } as GameEvent),
      /another branch/,
      type,
    );
    assert.equal(current.headSequence, 0, type);
  }
});

test("authority and configuration transitions reject stale and non-monotonic metadata", () => {
  const current = initial();
  const authority = event("AUTHORITY_EPOCH_CHANGED");
  const badAuthority = {
    ...authority,
    payload: { ...authority.payload, newEpoch: 3 },
  } as GameEvent;
  assert.throws(() => reduceEvent(current, badAuthority), /advance exactly one epoch/);

  const config = event("CAMPAIGN_CONFIG_CHANGED");
  const badConfig = {
    ...config,
    payload: { ...config.payload, previousRevision: 0 },
  } as GameEvent;
  assert.throws(() => reduceEvent(current, badConfig), /advance exactly one revision/);

  const migration = event("CONTENT_MIGRATION_APPLIED");
  const badMigration = {
    ...migration,
    rulesetVersion: "2026.1",
  } as GameEvent;
  assert.throws(() => reduceEvent(current, badMigration), /target version/);
  assert.equal(current.headSequence, 0);
});

test("damage reducer consumes temporary HP first and then current HP using recorded deltas", () => {
  const current = initial();
  const next = reduceEvent(current, event("DAMAGE_APPLIED"));
  assert.deepEqual(next.runtime.combatantHealth["entity-b"], {
    entityId: "entity-b", maximumHitPoints: 10, currentHitPoints: 4, temporaryHitPoints: 0,
  });
  assert.equal(Object.keys(next.runtime.combatFacts).length, 1);
  assert.equal(current.runtime.combatantHealth["entity-b"]?.currentHitPoints, 6);
  assert.equal(current.runtime.combatantHealth["entity-b"]?.temporaryHitPoints, 2);
});

test("healing reducer applies only the actual HP gain and caps at maximum HP", () => {
  const current = initial();
  const next = reduceEvent(current, event("HEALING_APPLIED"));
  assert.equal(next.runtime.combatantHealth["entity-b"]?.currentHitPoints, 10);
  assert.equal(next.runtime.combatantHealth["entity-b"]?.temporaryHitPoints, 2);
});

test("health reducers reject missing references and inconsistent actual deltas", () => {
  const current = initial();
  const damage = event("DAMAGE_APPLIED");
  const impossible = { ...damage, payload: { ...damage.payload, hpLost: 3 } } as GameEvent;
  assert.throws(() => reduceEvent(current, impossible), (error: unknown) => {
    assert.equal((error as { code?: string }).code, "INVALID_TRANSITION");
    return true;
  });
  const missingTarget = { ...damage, payload: { ...damage.payload, targetId: "unknown" } } as GameEvent;
  assert.throws(() => reduceEvent(current, missingTarget), (error: unknown) => {
    assert.equal((error as { code?: string }).code, "UNKNOWN_REFERENCE");
    return true;
  });
  const missingSource = { ...damage, payload: { ...damage.payload, sourceId: "unknown" } } as GameEvent;
  assert.throws(() => reduceEvent(current, missingSource), (error: unknown) => {
    assert.equal((error as { code?: string }).code, "UNKNOWN_REFERENCE");
    return true;
  });
  assert.equal(current.headSequence, 0);
  assert.equal(current.runtime.combatantHealth["entity-b"]?.currentHitPoints, 6);
});

test("health reducer batches are atomic when a later health transition is invalid", () => {
  const current = initial();
  const first = event("DAMAGE_APPLIED", 1);
  const second = { ...event("HEALING_APPLIED", 2), payload: { ...event("HEALING_APPLIED", 2).payload, hpGained: 4 } } as GameEvent;
  assert.throws(() => reduceEvents(current, [first, second]), /does not match/);
  assert.equal(current.headSequence, 0);
  assert.equal(current.runtime.combatantHealth["entity-b"]?.currentHitPoints, 6);
  assert.equal(Object.keys(current.runtime.combatFacts).length, 0);
});

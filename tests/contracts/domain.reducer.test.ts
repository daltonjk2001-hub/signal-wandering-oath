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

function initial(atZero = false, withInventory = false): CampaignProjection {
  return createInitialCampaignProjection({
    campaign: {
      id: campaignId, name: "Reducer Test",
      rules: { profileId: asRulesProfileId("rules-2024"), profileVersion: "2024.1", dials: {} },
      contentPacks: [], worldIds: ["world-1" as never], adventureIds: [], entityIds: ["entity-a" as never, "entity-b" as never], branchIds: [branchId],
      createdAt: at, updatedAt: at, schemaVersion: 1,
    },
    worlds: [{ id: "world-1" as never, campaignId, name: "World", locationIds: ["location-1" as never], metadata: {}, schemaVersion: 1 }], adventures: [], locations: [{ id: "location-1" as never, campaignId, worldId: "world-1" as never, name: "Location", zoneIds: ["zone-1" as never], tags: [], schemaVersion: 1 }], zones: [{ id: "zone-1" as never, campaignId, locationId: "location-1" as never, name: "Zone", adjacentZoneIds: [], features: [], hazards: [], schemaVersion: 1 }], scenes: [], encounters: [], entities: [
      { identity: { id: "entity-a" as never, campaignId, name: "Source", kind: "character", tags: [], visibility: "party", createdAt: at, updatedAt: at }, profile: { id: "profile-a" as never, entityId: "entity-a" as never, characterRole: "player-character", playerId: "player-a" as never, data: {}, schemaVersion: 1 } },
      { identity: { id: "entity-b" as never, campaignId, name: "Target", kind: "creature", tags: [], visibility: "party", createdAt: at, updatedAt: at }, profile: { id: "profile-b" as never, entityId: "entity-b" as never, data: {}, schemaVersion: 1 } },
    ],
    combatantHealth: [{ entityId: "entity-b" as never, maximumHitPoints: 10, currentHitPoints: atZero ? 0 : 6, temporaryHitPoints: atZero ? 0 : 2, zeroHpPolicy: "death-saves", lifecycle: atZero ? { state: "unconscious", deathSaveSuccesses: 0, deathSaveFailures: 0 } : { state: "active" } }],
    inventory: withInventory ? [{ entityId: "entity-b" as never, itemId: "sword", quantity: 2, heldQuantity: 1 }] : [],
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
  } else if (type === "ITEM_GRANTED") { payload = { entityId: "entity-b", itemId: "sword", quantity: 1, sourceId: "entity-a" };
  } else if (type === "ITEM_CONSUMED") { payload = { entityId: "entity-b", itemId: "sword", quantity: 1, reason: "test" };
  } else if (type === "ITEM_TRANSFERRED") { payload = { fromEntityId: "entity-b", toEntityId: "entity-a", itemId: "sword", quantity: 1 };
  } else if (type === "ITEM_HELD") { payload = { entityId: "entity-b", itemId: "sword", quantity: 1 };
  } else if (type === "ITEM_DROPPED") { payload = { entityId: "entity-b", itemId: "sword", quantity: 1, zoneId: "zone-1", reason: "test drop" };
  } else if (type === "PRONE_APPLIED" || type === "PRONE_REMOVED") {
    payload = { entityId: "entity-b", sourceId: "entity-a", reason: "test transition" };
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
  assert.equal(GAME_EVENT_TYPES.length, 46);
  for (const [index, type] of GAME_EVENT_TYPES.entries()) {
    let current = type === "PRONE_REMOVED" ? initial(true) : ["ITEM_CONSUMED","ITEM_TRANSFERRED","ITEM_HELD","ITEM_DROPPED"].includes(type) ? initial(false,true) : initial();
    let committed = event(type);
    if (type === "DEATH_SAVE_RESOLVED") {
      current = initial(true);
      const roll = { ...event("DICE_ROLLED"), payload: { rollId: "roll-death", purpose: "death-save", formula: "1d20", seedReference: "seed", faces: [12], modifiers: [], total: 12 } } as GameEvent;
      current = reduceEvent(current, roll);
      committed = { ...committed, sequence: 2, payload: { entityId: "entity-b", rollEventId: roll.id, d20: 12 }, causedByEventIds: [roll.id] } as GameEvent;
    } else if (type === "ENTITY_STABILIZED") {
      current = initial(true);
      const check = { ...event("CHECK_RESOLVED"), payload: { actorEntityId: "entity-a", targetEntityId: "entity-b", ability: "wisdom", dc: 10, total: 12, margin: 2, outcome: "success", rollId: "roll-medicine" } } as GameEvent;
      current = reduceEvent(current, check);
      committed = { ...committed, sequence: 2, payload: { entityId: "entity-b", sourceId: "entity-a", method: "medicine", resolutionEventId: check.id }, causedByEventIds: [check.id] } as GameEvent;
    } else if (type === "ENTITY_FIRST_AID_APPLIED") {
      const attack = { ...event("ATTACK_RESOLVED"), payload: { attackerId: "entity-a", targetId: "entity-b", abilityId: "ability-melee", attackType: "melee", hit: true, critical: false, attackTotal: 15, targetAC: 12, rollId: "attack-roll" } } as GameEvent;
      current = reduceEvent(current, attack);
      const damage = { ...event("DAMAGE_APPLIED", 2), payload: { sourceId: "entity-a", targetId: "entity-b", packets: [{ damageType: "bludgeoning", amountAfterMitigation: 8 }], totalAfterMitigation: 8, hpLost: 5, tempHpLost: 2, critical: false, zeroHpOutcome: "knocked-out", zeroHpReason: "nonlethal-melee", attackEventId: attack.id }, causedByEventIds: [attack.id] } as GameEvent;
      current = reduceEvent(current, damage);
      const check = { ...event("CHECK_RESOLVED", 3), payload: { actorEntityId: "entity-a", targetEntityId: "entity-b", ability: "wisdom", dc: 10, total: 12, margin: 2, outcome: "success", rollId: "first-aid-roll" } } as GameEvent;
      current = reduceEvent(current, check);
      committed = { ...committed, sequence: 4, payload: { entityId: "entity-b", sourceId: "entity-a", resolutionEventId: check.id }, causedByEventIds: [check.id] } as GameEvent;
    }
    const next = reduceEvent(current, committed);
    assert.equal(next.headSequence, committed.sequence, type);
    assert.equal(next.appliedEventIds[committed.id], true, type);
    assert.notEqual(next, current, type);
    assert.equal(current.headSequence, type === "DEATH_SAVE_RESOLVED" || type === "ENTITY_STABILIZED" ? 1 : type === "ENTITY_FIRST_AID_APPLIED" ? 3 : 0, type);
    const slices = Object.entries(next.runtime).filter(([name]) => name !== "combatantHealth" && name !== "combatantPosture" && name !== "inventory" && name !== "droppedItems").map(([, slice]) => slice as Readonly<Record<string, unknown>>);
    assert.equal(slices.reduce((sum, slice) => sum + Object.keys(slice).length, 0), type === "DEATH_SAVE_RESOLVED" || type === "ENTITY_STABILIZED" ? 2 : type === "ENTITY_FIRST_AID_APPLIED" ? 4 : 1, type);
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
      Object.entries(current.runtime).filter(([name]) => name !== "combatantHealth" && name !== "combatantPosture").reduce((count, [, slice]) => count + Object.keys(slice).length, 0),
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
  assert.equal(next.runtime.combatantHealth["entity-b"]?.entityId, "entity-b");
  assert.equal(next.runtime.combatantHealth["entity-b"]?.maximumHitPoints, 10);
  assert.equal(next.runtime.combatantHealth["entity-b"]?.currentHitPoints, 4);
  assert.equal(next.runtime.combatantHealth["entity-b"]?.temporaryHitPoints, 0);
  assert.equal(next.runtime.combatantHealth["entity-b"]?.lifecycle.state, "active");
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

function damageToZero(outcome: "unconscious" | "dead", reason?: "dies-at-zero" | "massive-damage"): GameEvent {
  return {
    ...event("DAMAGE_APPLIED"),
    payload: {
      sourceId: "entity-a", targetId: "entity-b",
      packets: [{ damageType: "slashing", amountAfterMitigation: 8 }],
      totalAfterMitigation: 8, hpLost: 6, tempHpLost: 2, critical: false,
      zeroHpOutcome: outcome, ...(reason === undefined ? {} : { zeroHpReason: reason }),
    },
  } as GameEvent;
}

function rollThenDeathSave(d20: number, sequence = 2): { readonly state: CampaignProjection; readonly save: GameEvent } {
  const base = initial(true);
  const roll = {
    ...event("DICE_ROLLED"),
    payload: { rollId: "roll-death-" + d20, purpose: "death-save", formula: "1d20", seedReference: "seed", faces: [d20], modifiers: [], total: d20 },
  } as GameEvent;
  const withRoll = reduceEvent(base, roll);
  return {
    state: withRoll,
    save: {
      ...event("DEATH_SAVE_RESOLVED", sequence),
      payload: { entityId: "entity-b", rollEventId: roll.id, d20 }, causedByEventIds: [roll.id],
    } as GameEvent,
  };
}

test("damage that first reaches 0 HP requires and applies an explicit policy outcome", () => {
  const current = initial();
  const next = reduceEvent(current, damageToZero("unconscious"));
  assert.equal(next.runtime.combatantHealth["entity-b"]?.currentHitPoints, 0);
  assert.deepEqual(next.runtime.combatantHealth["entity-b"]?.lifecycle, {
    state: "unconscious", deathSaveSuccesses: 0, deathSaveFailures: 0,
  });
  assert.throws(() => reduceEvent(current, {
    ...damageToZero("unconscious"),
    payload: { ...damageToZero("unconscious").payload, zeroHpOutcome: undefined },
  } as unknown as GameEvent), /Zero-HP outcome/);
});

test("massive damage and dies-at-zero policies produce terminal death", () => {
  const current = initial();
  const massive = {
    ...event("DAMAGE_APPLIED"),
    payload: {
      sourceId: "entity-a", targetId: "entity-b",
      packets: [{ damageType: "force", amountAfterMitigation: 18 }],
      totalAfterMitigation: 18, hpLost: 6, tempHpLost: 2, critical: false,
      zeroHpOutcome: "dead", zeroHpReason: "massive-damage",
    },
  } as GameEvent;
  const dead = reduceEvent(current, massive);
  assert.equal(dead.runtime.combatantHealth["entity-b"]?.lifecycle.state, "dead");

  const monsterSeed = initial();
  const monsterHealth = monsterSeed.runtime.combatantHealth["entity-b"]!;
  const monsterState = Object.freeze({
    ...monsterSeed,
    runtime: Object.freeze({
      ...monsterSeed.runtime,
      combatantHealth: Object.freeze({
        ...monsterSeed.runtime.combatantHealth,
        "entity-b": Object.freeze({ ...monsterHealth, zeroHpPolicy: "dies-at-zero" as const }),
      }),
    }),
  });
  const monsterDamage = {
    ...damageToZero("dead", "dies-at-zero"),
    sequence: 1,
  } as GameEvent;
  assert.equal(reduceEvent(monsterState, monsterDamage).runtime.combatantHealth["entity-b"]?.lifecycle.state, "dead");
});

test("death saves implement natural 1, natural 20, three successes, and three failures", () => {
  const naturalOne = rollThenDeathSave(1);
  const afterOne = reduceEvent(naturalOne.state, naturalOne.save);
  assert.deepEqual(afterOne.runtime.combatantHealth["entity-b"]?.lifecycle, {
    state: "unconscious", deathSaveSuccesses: 0, deathSaveFailures: 2,
  });

  const naturalTwenty = rollThenDeathSave(20);
  const recovered = reduceEvent(naturalTwenty.state, naturalTwenty.save);
  assert.equal(recovered.runtime.combatantHealth["entity-b"]?.currentHitPoints, 1);
  assert.equal(recovered.runtime.combatantHealth["entity-b"]?.lifecycle.state, "active");

  let successes = initial(true);
  for (let i = 1; i <= 3; i++) {
    const prepared = rollThenDeathSave(12, i + 1);
    const state = i === 1 ? prepared.state : successes;
    const save = i === 1 ? prepared.save : {
      ...event("DEATH_SAVE_RESOLVED", state.headSequence + 1), id: asEventId("death-success-" + i),
      payload: { entityId: "entity-b", rollEventId: "roll-success-" + i, d20: 12 }, causedByEventIds: ["roll-success-" + i as never],
    } as GameEvent;
    if (i > 1) {
      const roll = { ...event("DICE_ROLLED", state.headSequence + 1), id: asEventId("roll-success-" + i), payload: { rollId: "roll-success-" + i, purpose: "death-save", formula: "1d20", seedReference: "seed", faces: [12], modifiers: [], total: 12 } } as GameEvent;
      const withRoll = reduceEvent(state, roll);
      successes = reduceEvent(withRoll, { ...save, sequence: withRoll.headSequence + 1, payload: { entityId: "entity-b", rollEventId: roll.id, d20: 12 } } as GameEvent);
    } else {
      successes = reduceEvent(state, save);
    }
  }
  assert.equal(successes.runtime.combatantHealth["entity-b"]?.lifecycle.state, "stable");

  const failures = initial(true);
  let dead = failures;
  for (let i = 1; i <= 3; i++) {
    const roll = { ...event("DICE_ROLLED", dead.headSequence + 1), id: asEventId("roll-failure-" + i), payload: { rollId: "roll-failure-" + i, purpose: "death-save", formula: "1d20", seedReference: "seed", faces: [2], modifiers: [], total: 2 } } as GameEvent;
    const withRoll = reduceEvent(dead, roll);
    const save = { ...event("DEATH_SAVE_RESOLVED", withRoll.headSequence + 1), id: asEventId("death-failure-" + i), payload: { entityId: "entity-b", rollEventId: roll.id, d20: 2 }, causedByEventIds: [roll.id] } as GameEvent;
    dead = reduceEvent(withRoll, save);
  }
  assert.equal(dead.runtime.combatantHealth["entity-b"]?.lifecycle.state, "dead");
});

test("damage while unconscious or stable creates death-save failures and critical damage counts twice", () => {
  const base = initial(true);
  const damage = {
    ...event("DAMAGE_APPLIED"),
    payload: {
      sourceId: "entity-a", targetId: "entity-b",
      packets: [{ damageType: "fire", amountAfterMitigation: 2 }],
      totalAfterMitigation: 2, hpLost: 0, tempHpLost: 0, critical: true,
    },
  } as GameEvent;
  const next = reduceEvent(base, damage);
  assert.deepEqual(next.runtime.combatantHealth["entity-b"]?.lifecycle, {
    state: "unconscious", deathSaveSuccesses: 0, deathSaveFailures: 2,
  });
  const stableSeed = Object.freeze({
    ...base,
    runtime: Object.freeze({
      ...base.runtime,
      combatantHealth: Object.freeze({
        ...base.runtime.combatantHealth,
        "entity-b": Object.freeze({ ...base.runtime.combatantHealth["entity-b"]!, lifecycle: { state: "stable" as const } }),
      }),
    }),
  });
  const stableDamage = { ...damage, id: asEventId("damage-stable"), sequence: 1, payload: { ...damage.payload, critical: false } } as GameEvent;
  const unstabilized = reduceEvent(stableSeed, stableDamage);
  assert.deepEqual(unstabilized.runtime.combatantHealth["entity-b"]?.lifecycle, {
    state: "unconscious", deathSaveSuccesses: 0, deathSaveFailures: 1,
  });
});

test("healing from 0 HP restores active state and dead combatants are terminal", () => {
  const current = initial(true);
  const healing = {
    ...event("HEALING_APPLIED"),
    payload: { sourceId: "entity-a", targetId: "entity-b", requestedAmount: 4, hpGained: 4 },
  } as GameEvent;
  const healed = reduceEvent(current, healing);
  assert.equal(healed.runtime.combatantHealth["entity-b"]?.currentHitPoints, 4);
  assert.equal(healed.runtime.combatantHealth["entity-b"]?.lifecycle.state, "active");
  const dead = {
    ...current,
    runtime: Object.freeze({
      ...current.runtime,
      combatantHealth: Object.freeze({
        ...current.runtime.combatantHealth,
        "entity-b": Object.freeze({ ...current.runtime.combatantHealth["entity-b"]!, lifecycle: { state: "dead" as const, causeEventId: asEventId("death-event") } }),
      }),
    }),
  };
  assert.throws(() => reduceEvent(dead, healing), /dead combatant/);
});

test("stabilization requires a successful committed Wisdom check for the target", () => {
  const base = initial(true);
  const check = {
    ...event("CHECK_RESOLVED"),
    payload: { actorEntityId: "entity-a", targetEntityId: "entity-b", ability: "wisdom", dc: 10, total: 12, margin: 2, outcome: "success", rollId: "medicine-roll" },
  } as GameEvent;
  const withCheck = reduceEvent(base, check);
  const stabilized = {
    ...event("ENTITY_STABILIZED", 2),
    payload: { entityId: "entity-b", sourceId: "entity-a", method: "medicine", resolutionEventId: check.id },
    causedByEventIds: [check.id],
  } as GameEvent;
  const next = reduceEvent(withCheck, stabilized);
  assert.equal(next.runtime.combatantHealth["entity-b"]?.lifecycle.state, "stable");
  assert.equal(next.runtime.combatantPosture["entity-b"], "prone");
});

test("damage at 0 HP equal to maximum HP causes immediate death even when temporary HP absorbs it", () => {
  const base = initial(true);
  const health = base.runtime.combatantHealth["entity-b"]!;
  const withTempHp = Object.freeze({
    ...base,
    runtime: Object.freeze({
      ...base.runtime,
      combatantHealth: Object.freeze({
        ...base.runtime.combatantHealth,
        "entity-b": Object.freeze({ ...health, temporaryHitPoints: 12 }),
      }),
    }),
  });
  const damage = {
    ...event("DAMAGE_APPLIED"),
    payload: {
      sourceId: "entity-a", targetId: "entity-b",
      packets: [{ damageType: "fire", amountAfterMitigation: 10 }],
      totalAfterMitigation: 10, hpLost: 0, tempHpLost: 10, critical: false,
    },
  } as GameEvent;
  const next = reduceEvent(withTempHp, damage);
  assert.equal(next.runtime.combatantHealth["entity-b"]?.lifecycle.state, "dead");
});

test("death saves reject non-death-save rolls and stabilizing checks that are not DC 10", () => {
  const base = initial(true);
  const wrongRoll = {
    ...event("DICE_ROLLED"),
    payload: { rollId: "roll-wrong", purpose: "attack", formula: "1d20", seedReference: "seed", faces: [12], modifiers: [], total: 12 },
  } as GameEvent;
  const withRoll = reduceEvent(base, wrongRoll);
  const save = {
    ...event("DEATH_SAVE_RESOLVED", 2),
    payload: { entityId: "entity-b", rollEventId: wrongRoll.id, d20: 12 },
    causedByEventIds: [wrongRoll.id],
  } as GameEvent;
  assert.throws(() => reduceEvent(withRoll, save), /committed single-d20 roll/);

  const check = {
    ...event("CHECK_RESOLVED"),
    payload: { actorEntityId: "entity-a", targetEntityId: "entity-b", ability: "wisdom", dc: 15, total: 16, margin: 1, outcome: "success", rollId: "medicine-roll" },
  } as GameEvent;
  const withCheck = reduceEvent(base, check);
  const stabilize = {
    ...event("ENTITY_STABILIZED", 2),
    payload: { entityId: "entity-b", sourceId: "entity-a", method: "medicine", resolutionEventId: check.id },
    causedByEventIds: [check.id],
  } as GameEvent;
  assert.throws(() => reduceEvent(withCheck, stabilize), /successful Wisdom check/);
});


function nonlethalKnockoutSequence(): { readonly state: CampaignProjection; readonly attack: GameEvent; readonly knockout: GameEvent } {
  const base = initial();
  const attack = {
    ...event("ATTACK_RESOLVED"),
    payload: { attackerId: "entity-a", targetId: "entity-b", abilityId: "ability-melee", attackType: "melee", hit: true, critical: false, attackTotal: 15, targetAC: 12, rollId: "attack-roll" },
  } as GameEvent;
  const withAttack = reduceEvent(base, attack);
  const knockout = {
    ...event("DAMAGE_APPLIED", 2),
    payload: {
      sourceId: "entity-a", targetId: "entity-b",
      packets: [{ damageType: "bludgeoning", amountAfterMitigation: 8 }],
      totalAfterMitigation: 8, hpLost: 5, tempHpLost: 2, critical: false,
      zeroHpOutcome: "knocked-out", zeroHpReason: "nonlethal-melee", attackEventId: attack.id,
    },
    causedByEventIds: [attack.id],
  } as GameEvent;
  return { state: reduceEvent(withAttack, knockout), attack, knockout };
}

test("nonlethal melee knockout leaves 1 HP and starts a distinct Short Rest lifecycle", () => {
  const { state, knockout } = nonlethalKnockoutSequence();
  const health = state.runtime.combatantHealth["entity-b"]!;
  assert.equal(health.currentHitPoints, 1);
  assert.equal(health.temporaryHitPoints, 0);
  assert.equal(health.lifecycle.state, "knocked-out");
  if (health.lifecycle.state === "knocked-out") assert.equal(health.lifecycle.shortRestStartedAtEventId, knockout.id);
});

test("nonlethal knockout rejects ranged, missed, unrelated, and nonlethal metadata without a qualifying hit", () => {
  const base = initial();
  for (const attackType of ["ranged", "melee"] as const) {
    const attack = { ...event("ATTACK_RESOLVED"), payload: { attackerId: "entity-a", targetId: "entity-b", abilityId: "ability", attackType, hit: attackType === "melee", critical: false, attackTotal: 15, targetAC: 12, rollId: "roll" } } as GameEvent;
    const withAttack = reduceEvent(base, attack);
    const knockout = { ...event("DAMAGE_APPLIED", 2), payload: { sourceId: "entity-a", targetId: "entity-b", packets: [{ damageType: "bludgeoning", amountAfterMitigation: 8 }], totalAfterMitigation: 8, hpLost: 5, tempHpLost: 2, critical: false, zeroHpOutcome: "knocked-out", zeroHpReason: "nonlethal-melee", attackEventId: attack.id }, causedByEventIds: [attack.id] } as GameEvent;
    if (attackType === "ranged") assert.throws(() => reduceEvent(withAttack, knockout), /Nonlethal knockout requires/);
    else assert.equal(reduceEvent(withAttack, knockout).runtime.combatantHealth["entity-b"]?.currentHitPoints, 1);
  }
  const noAttackRef = { ...event("DAMAGE_APPLIED"), payload: { ...event("DAMAGE_APPLIED").payload, zeroHpOutcome: "knocked-out", zeroHpReason: "nonlethal-melee" } } as GameEvent;
  assert.throws(() => reduceEvent(base, noAttackRef), /Recorded HP losses/);
});

test("healing ends a nonlethal knockout early and first aid requires a successful DC 10 Wisdom check", () => {
  const { state } = nonlethalKnockoutSequence();
  const healing = { ...event("HEALING_APPLIED", 3), payload: { sourceId: "entity-a", targetId: "entity-b", requestedAmount: 2, hpGained: 2 } } as GameEvent;
  const healed = reduceEvent(state, healing);
  assert.equal(healed.runtime.combatantHealth["entity-b"]?.currentHitPoints, 3);
  assert.equal(healed.runtime.combatantHealth["entity-b"]?.lifecycle.state, "active");

  const knockedOut = nonlethalKnockoutSequence();
  const check = { ...event("CHECK_RESOLVED", 3), payload: { actorEntityId: "entity-a", targetEntityId: "entity-b", ability: "wisdom", dc: 10, total: 10, margin: 0, outcome: "success", rollId: "medicine" } } as GameEvent;
  const withCheck = reduceEvent(knockedOut.state, check);
  const firstAid = { ...event("ENTITY_FIRST_AID_APPLIED", 4), payload: { entityId: "entity-b", sourceId: "entity-a", resolutionEventId: check.id }, causedByEventIds: [check.id] } as GameEvent;
  const recovered = reduceEvent(withCheck, firstAid);
  assert.equal(recovered.runtime.combatantHealth["entity-b"]?.currentHitPoints, 1);
  assert.equal(recovered.runtime.combatantHealth["entity-b"]?.lifecycle.state, "active");
  assert.equal(recovered.runtime.combatantPosture["entity-b"], "prone");

  const failedCheck = { ...event("CHECK_RESOLVED", 3), payload: { actorEntityId: "entity-a", targetEntityId: "entity-b", ability: "wisdom", dc: 10, total: 9, margin: -1, outcome: "failure", rollId: "medicine-fail" } } as GameEvent;
  const withFailedCheck = reduceEvent(knockedOut.state, failedCheck);
  const invalidAid = { ...firstAid, id: asEventId("invalid-first-aid"), sequence: 4, payload: { entityId: "entity-b", sourceId: "entity-a", resolutionEventId: failedCheck.id }, causedByEventIds: [failedCheck.id] } as GameEvent;
  assert.throws(() => reduceEvent(withFailedCheck, invalidAid), /First aid requires/);
});

test("only the associated completed Short Rest ends a nonlethal knockout", () => {
  const { state, knockout } = nonlethalKnockoutSequence();
  const wrongRest = { ...event("REST_COMPLETED", 3), payload: { entityId: "entity-b", restType: "short", elapsedMinutes: 60, recoveredResourceIds: [], startEventId: "unrelated-rest" }, causedByEventIds: ["unrelated-rest" as never] } as GameEvent;
  assert.throws(() => reduceEvent(state, wrongRest), /associated Short Rest/);
  const rest = { ...event("REST_COMPLETED", 3), payload: { entityId: "entity-b", restType: "short", elapsedMinutes: 60, recoveredResourceIds: [], startEventId: knockout.id }, causedByEventIds: [knockout.id] } as GameEvent;
  const recovered = reduceEvent(state, rest);
  assert.equal(recovered.runtime.combatantHealth["entity-b"]?.currentHitPoints, 1);
  assert.equal(recovered.runtime.combatantHealth["entity-b"]?.lifecycle.state, "active");
});


test("Unconscious, Stable, and knocked-out lifecycle states enter Prone and healing recovery preserves it", () => {
  const unconscious = reduceEvent(initial(), damageToZero("unconscious"));
  assert.equal(unconscious.runtime.combatantPosture["entity-b"], "prone");
  const healed = reduceEvent(unconscious, { ...event("HEALING_APPLIED", 2), payload: { sourceId: "entity-a", targetId: "entity-b", requestedAmount: 3, hpGained: 3 } } as GameEvent);
  assert.equal(healed.runtime.combatantHealth["entity-b"]?.lifecycle.state, "active");
  assert.equal(healed.runtime.combatantPosture["entity-b"], "prone");
  const knocked = initial();
  const attack = { ...event("ATTACK_RESOLVED"), payload: { attackerId: "entity-a", targetId: "entity-b", abilityId: "melee", attackType: "melee", hit: true, critical: false, attackTotal: 15, targetAC: 10, rollId: "roll" } } as GameEvent;
  const withAttack = reduceEvent(knocked, attack);
  const damage = { ...event("DAMAGE_APPLIED", 2), payload: { sourceId: "entity-a", targetId: "entity-b", packets: [{ damageType: "bludgeoning", amountAfterMitigation: 8 }], totalAfterMitigation: 8, hpLost: 5, tempHpLost: 2, critical: false, zeroHpOutcome: "knocked-out", zeroHpReason: "nonlethal-melee", attackEventId: attack.id }, causedByEventIds: [attack.id] } as GameEvent;
  assert.equal(reduceEvent(withAttack, damage).runtime.combatantPosture["entity-b"], "prone");
});

test("Prone application and removal are explicit validated immutable transitions", () => {
  const current = initial();
  const applied = reduceEvent(current, event("PRONE_APPLIED"));
  assert.equal(applied.runtime.combatantPosture["entity-b"], "prone");
  assert.ok(Object.isFrozen(applied.runtime.combatantPosture));
  assert.equal(current.runtime.combatantPosture["entity-b"], "standing");
  assert.throws(() => reduceEvent(applied, { ...event("PRONE_APPLIED", 2), id: asEventId("duplicate-prone") } as GameEvent), /already Prone/);
  const removed = reduceEvent(applied, { ...event("PRONE_REMOVED", 2), id: asEventId("remove-prone") } as GameEvent);
  assert.equal(removed.runtime.combatantPosture["entity-b"], "standing");
  assert.throws(() => reduceEvent(removed, { ...event("PRONE_REMOVED", 3), id: asEventId("remove-prone-again") } as GameEvent), /only be removed/);
  const unknown = { ...event("PRONE_APPLIED"), payload: { entityId: "missing", sourceId: "entity-a", reason: "test" } } as GameEvent;
  assert.throws(() => reduceEvent(current, unknown), /known source and target/);
});

test("inventory grant, hold, consume, transfer, and drop semantics are deterministic", () => {
  const base=initial(false,true);
  const held=reduceEvent(base,{...event("ITEM_HELD"),payload:{entityId:"entity-b",itemId:"sword",quantity:1}} as GameEvent);
  assert.equal(held.runtime.inventory["entity-b:sword"]?.heldQuantity,2);
  const consumed=reduceEvent(base,{...event("ITEM_CONSUMED"),payload:{entityId:"entity-b",itemId:"sword",quantity:1,reason:"used"}} as GameEvent);
  assert.equal(consumed.runtime.inventory["entity-b:sword"]?.quantity,1);
  const transferred=reduceEvent(base,{...event("ITEM_TRANSFERRED"),payload:{fromEntityId:"entity-b",toEntityId:"entity-a",itemId:"sword",quantity:1}} as GameEvent);
  assert.equal(transferred.runtime.inventory["entity-a:sword"]?.quantity,1);
  const dropped=reduceEvent(base,{...event("ITEM_DROPPED"),payload:{entityId:"entity-b",itemId:"sword",quantity:1,zoneId:"zone-1",reason:"put down"}} as GameEvent);
  assert.equal(dropped.runtime.inventory["entity-b:sword"]?.heldQuantity,0);
  assert.equal(dropped.runtime.droppedItems["event-ITEM_DROPPED"]?.quantity,1);
  assert.throws(()=>reduceEvent(base,{...event("ITEM_CONSUMED"),payload:{entityId:"entity-b",itemId:"sword",quantity:2,reason:"too many"}} as GameEvent),/carried, non-held/);
});

test("entering Unconscious drops every held stack into the committed drop zone", () => {
  const base=initial(false,true), damage=damageToZero("unconscious");
  const next=reduceEvent(base,{...damage,payload:{...damage.payload,dropZoneId:"zone-1"}} as GameEvent);
  assert.equal(next.runtime.inventory["entity-b:sword"]?.quantity,1);
  assert.equal(next.runtime.inventory["entity-b:sword"]?.heldQuantity,0);
  assert.equal(next.runtime.droppedItems[damage.id+":sword"]?.quantity,1);
  assert.equal(next.runtime.droppedItems[damage.id+":sword"]?.zoneId,"zone-1");
  assert.equal(base.runtime.inventory["entity-b:sword"]?.heldQuantity,1);
  assert.throws(()=>reduceEvent(base,damage),/valid dropZoneId/);
});

test("Prone posture replay is deterministic and invalid batches are atomic", () => {
  const current = initial();
  const applied = event("PRONE_APPLIED", 1);
  const removed = { ...event("PRONE_REMOVED", 2), id: asEventId("remove-prone-replay") } as GameEvent;
  const replay = reduceEvents(current, [applied, removed]);
  assert.deepEqual(reduceEvents(current, [applied, removed]), replay);
  assert.equal(replay.runtime.combatantPosture["entity-b"], "standing");
  const duplicateApply = { ...event("PRONE_APPLIED", 2), id: asEventId("duplicate-prone-replay") } as GameEvent;
  assert.throws(() => reduceEvents(current, [applied, duplicateApply]), /already Prone/);
  assert.equal(current.headSequence, 0);
  assert.equal(current.runtime.combatantPosture["entity-b"], "standing");
});

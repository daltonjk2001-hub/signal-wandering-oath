import { assertNeverEvent, type GameEvent, type GameEventType } from "./event";
import type { CampaignProjection, CampaignRuntimeProjection, CombatantHealthState } from "./projection";
import { assertReducerEventEnvelope, ReducerError } from "./reducer-guards";

type EventOf<T extends GameEventType> = Extract<GameEvent, { readonly type: T }>;
type EventMap<T extends GameEventType> = Readonly<Record<string, EventOf<T>>>;

function freezeMap<T>(value: Record<string, T>): Readonly<Record<string, T>> {
  return Object.freeze(value);
}

function deepFreezeCopy<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => deepFreezeCopy(item))) as T;
  }
  const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    copy[key] = deepFreezeCopy(child);
  }
  return Object.freeze(copy) as T;
}

function appendFact<T extends GameEventType>(
  current: Readonly<Record<string, EventOf<T>>>,
  event: EventOf<T>,
): Readonly<Record<string, EventOf<T>>> {
  if (Object.prototype.hasOwnProperty.call(current, event.id)) {
    throw new ReducerError("INVALID_TRANSITION", "Fact identity already exists in its projection slice", {
      eventId: event.id, eventType: event.type, expected: "unused event identity", actual: event.id,
    });
  }
  return freezeMap({ ...current, [event.id]: deepFreezeCopy(event) });
}

function updateRuntime<K extends keyof CampaignRuntimeProjection, T extends GameEventType>(
  runtime: CampaignRuntimeProjection,
  key: K,
  event: EventOf<T>,
): CampaignRuntimeProjection {
  const next = { ...runtime } as CampaignRuntimeProjection;
  const slice = runtime[key] as Readonly<Record<string, GameEvent>>;
  (next as unknown as Record<string, unknown>)[key] = appendFact(
    slice as EventMap<T>, event as EventOf<T>,
  );
  return Object.freeze(next);
}

function reduceCombatHealthEvent(
  state: CampaignProjection,
  runtime: CampaignRuntimeProjection,
  event: Extract<GameEvent, { readonly type: "DAMAGE_APPLIED" | "HEALING_APPLIED" }>,
): CampaignRuntimeProjection {
  const { sourceId, targetId } = event.payload;
  const context = { eventId: event.id, eventType: event.type, campaignId: event.campaignId, branchId: event.branchId };
  if (state.entities[sourceId] === undefined) {
    throw new ReducerError("UNKNOWN_REFERENCE", "Combat event source entity does not exist", { ...context, actual: sourceId });
  }
  const prior = runtime.combatantHealth[targetId];
  if (state.entities[targetId] === undefined || prior === undefined) {
    throw new ReducerError("UNKNOWN_REFERENCE", "Combat event target has no initialized health state", { ...context, actual: targetId });
  }
  if (prior.lifecycle.state === "dead") {
    throw new ReducerError("INVALID_TRANSITION", "A dead combatant cannot receive ordinary damage or healing", { ...context, actual: prior.lifecycle.state });
  }

  let nextHealth: CombatantHealthState;
  if (event.type === "DAMAGE_APPLIED") {
    const { packets, totalAfterMitigation, hpLost, tempHpLost, critical, zeroHpOutcome, zeroHpReason } = event.payload;
    const packetTotal = packets.reduce((sum, packet) => sum + packet.amountAfterMitigation, 0);
    const numericValues = [totalAfterMitigation, hpLost, tempHpLost, ...packets.map((packet) => packet.amountAfterMitigation)];
    if (numericValues.some((value) => !Number.isSafeInteger(value) || value < 0) ||
        packetTotal !== totalAfterMitigation) {
      throw new ReducerError("INVALID_TRANSITION", "Damage payload amounts are invalid or inconsistent", { ...context });
    }
    const expectedTempHpLost = Math.min(prior.temporaryHitPoints, totalAfterMitigation);
    const remainingDamage = totalAfterMitigation - expectedTempHpLost;
    const expectedHpLost = Math.min(prior.currentHitPoints, remainingDamage);
    if (tempHpLost !== expectedTempHpLost || hpLost !== expectedHpLost) {
      throw new ReducerError("INVALID_TRANSITION", "Recorded HP losses do not match the target's prior HP and temporary HP", {
        ...context, expected: expectedHpLost + expectedTempHpLost, actual: hpLost + tempHpLost,
      });
    }

    let lifecycle: CombatantHealthState["lifecycle"] = prior.lifecycle;
    const nextHp = prior.currentHitPoints - hpLost;
    if (prior.currentHitPoints === 0 && totalAfterMitigation > 0) {
      if (zeroHpOutcome !== undefined || zeroHpReason !== undefined) {
        throw new ReducerError("INVALID_TRANSITION", "Damage to a creature already at 0 HP cannot declare a new zero-HP outcome", { ...context });
      }
      if (prior.zeroHpPolicy !== "death-saves") {
        throw new ReducerError("INVALID_TRANSITION", "A dies-at-zero combatant cannot remain alive at 0 HP", { ...context });
      }
      const priorFailures = prior.lifecycle.state === "unconscious" ? prior.lifecycle.deathSaveFailures : 0;
      const failures = priorFailures + (critical ? 2 : 1);
      if (totalAfterMitigation >= prior.maximumHitPoints || failures >= 3) {
        lifecycle = Object.freeze({ state: "dead", causeEventId: event.id });
      } else {
        lifecycle = Object.freeze({
          state: "unconscious",
          deathSaveSuccesses: prior.lifecycle.state === "unconscious" ? prior.lifecycle.deathSaveSuccesses : 0,
          deathSaveFailures: failures,
        });
      }
    } else if (prior.currentHitPoints > 0 && nextHp === 0) {
      let expectedOutcome: "unconscious" | "dead";
      let expectedReason: "dies-at-zero" | "massive-damage" | undefined;
      if (prior.zeroHpPolicy === "dies-at-zero") {
        expectedOutcome = "dead";
        expectedReason = "dies-at-zero";
      } else if (remainingDamage - prior.currentHitPoints >= prior.maximumHitPoints) {
        expectedOutcome = "dead";
        expectedReason = "massive-damage";
      } else {
        expectedOutcome = "unconscious";
      }
      if (zeroHpOutcome !== expectedOutcome || zeroHpReason !== expectedReason) {
        throw new ReducerError("INVALID_TRANSITION", "Zero-HP outcome does not match the combatant policy and damage result", {
          ...context, expected: expectedOutcome + (expectedReason ? ":" + expectedReason : ""), actual: zeroHpOutcome + (zeroHpReason ? ":" + zeroHpReason : ""),
        });
      }
      lifecycle = expectedOutcome === "dead"
        ? Object.freeze({ state: "dead", causeEventId: event.id })
        : Object.freeze({ state: "unconscious", deathSaveSuccesses: 0, deathSaveFailures: 0 });
    } else if (zeroHpOutcome !== undefined || zeroHpReason !== undefined) {
      throw new ReducerError("INVALID_TRANSITION", "A zero-HP outcome may only accompany damage that first reduces positive HP to 0", { ...context });
    }

    nextHealth = Object.freeze({
      ...prior,
      currentHitPoints: nextHp,
      temporaryHitPoints: prior.temporaryHitPoints - tempHpLost,
      lifecycle,
    });
  } else {
    const { requestedAmount, hpGained } = event.payload;
    if (!Number.isSafeInteger(requestedAmount) || requestedAmount < 0 ||
        !Number.isSafeInteger(hpGained) || hpGained < 0) {
      throw new ReducerError("INVALID_TRANSITION", "Healing amounts must be non-negative safe integers", { ...context });
    }
    const expectedHpGained = Math.min(requestedAmount, prior.maximumHitPoints - prior.currentHitPoints);
    if (hpGained !== expectedHpGained) {
      throw new ReducerError("INVALID_TRANSITION", "Recorded HP gained does not match the target's available HP capacity", {
        ...context, expected: expectedHpGained, actual: hpGained,
      });
    }
    nextHealth = Object.freeze({
      ...prior,
      currentHitPoints: prior.currentHitPoints + hpGained,
      lifecycle: hpGained > 0 ? Object.freeze({ state: "active" }) : prior.lifecycle,
    });
  }

  const combatFacts = appendFact(runtime.combatFacts, event);
  const combatantHealth = freezeMap({ ...runtime.combatantHealth, [targetId]: nextHealth });
  return Object.freeze({ ...runtime, combatFacts, combatantHealth });
}

function reduceDeathSaveEvent(
  state: CampaignProjection,
  runtime: CampaignRuntimeProjection,
  event: Extract<GameEvent, { readonly type: "DEATH_SAVE_RESOLVED" }>,
): CampaignRuntimeProjection {
  const { entityId, rollEventId, d20 } = event.payload;
  const context = { eventId: event.id, eventType: event.type, campaignId: event.campaignId, branchId: event.branchId };
  const prior = runtime.combatantHealth[entityId];
  if (state.entities[entityId] === undefined || prior === undefined) {
    throw new ReducerError("UNKNOWN_REFERENCE", "Death save target has no initialized health state", { ...context, actual: entityId });
  }
  if (prior.lifecycle.state !== "unconscious" || prior.currentHitPoints !== 0 || prior.zeroHpPolicy !== "death-saves") {
    throw new ReducerError("INVALID_TRANSITION", "Death saves require an unconscious combatant at 0 HP using the death-save policy", { ...context });
  }
  const roll = runtime.resolutionFacts[rollEventId];
  if (roll === undefined || roll.type !== "DICE_ROLLED" || roll.payload.purpose !== "death-save" || roll.payload.formula !== "1d20" || roll.payload.faces.length !== 1 || roll.payload.faces[0] !== d20 || !event.causedByEventIds.includes(rollEventId as never)) {
    throw new ReducerError("UNKNOWN_REFERENCE", "Death save must reference a committed single-d20 roll with the same face", { ...context, actual: rollEventId });
  }

  let lifecycle: CombatantHealthState["lifecycle"];
  let currentHitPoints = prior.currentHitPoints;
  if (d20 === 20) {
    currentHitPoints = 1;
    lifecycle = Object.freeze({ state: "active" });
  } else if (d20 === 1) {
    const failures = prior.lifecycle.deathSaveFailures + 2;
    lifecycle = failures >= 3
      ? Object.freeze({ state: "dead", causeEventId: event.id })
      : Object.freeze({ state: "unconscious", deathSaveSuccesses: prior.lifecycle.deathSaveSuccesses, deathSaveFailures: failures });
  } else if (d20 >= 10) {
    const successes = prior.lifecycle.deathSaveSuccesses + 1;
    lifecycle = successes >= 3
      ? Object.freeze({ state: "stable" })
      : Object.freeze({ state: "unconscious", deathSaveSuccesses: successes, deathSaveFailures: prior.lifecycle.deathSaveFailures });
  } else {
    const failures = prior.lifecycle.deathSaveFailures + 1;
    lifecycle = failures >= 3
      ? Object.freeze({ state: "dead", causeEventId: event.id })
      : Object.freeze({ state: "unconscious", deathSaveSuccesses: prior.lifecycle.deathSaveSuccesses, deathSaveFailures: failures });
  }
  const combatFacts = appendFact(runtime.combatFacts, event);
  const combatantHealth = freezeMap({
    ...runtime.combatantHealth,
    [entityId]: Object.freeze({ ...prior, currentHitPoints, lifecycle }),
  });
  return Object.freeze({ ...runtime, combatFacts, combatantHealth });
}

function reduceStabilizedEvent(
  state: CampaignProjection,
  runtime: CampaignRuntimeProjection,
  event: Extract<GameEvent, { readonly type: "ENTITY_STABILIZED" }>,
): CampaignRuntimeProjection {
  const { entityId, sourceId, method, resolutionEventId } = event.payload;
  const context = { eventId: event.id, eventType: event.type, campaignId: event.campaignId, branchId: event.branchId };
  const prior = runtime.combatantHealth[entityId];
  if (state.entities[entityId] === undefined || state.entities[sourceId] === undefined || prior === undefined) {
    throw new ReducerError("UNKNOWN_REFERENCE", "Stabilization source or target is not in the campaign health projection", { ...context });
  }
  const resolution = runtime.resolutionFacts[resolutionEventId];
  if (prior.currentHitPoints !== 0 || prior.lifecycle.state !== "unconscious" ||
      method !== "medicine" || resolution === undefined || resolution.type !== "CHECK_RESOLVED" ||
      resolution.payload.actorEntityId !== sourceId || resolution.payload.targetEntityId !== entityId ||
      resolution.payload.ability.toLowerCase() !== "wisdom" || resolution.payload.dc !== 10 || resolution.payload.total < 10 || resolution.payload.outcome.toLowerCase() !== "success" || !event.causedByEventIds.includes(resolutionEventId as never)) {
    throw new ReducerError("INVALID_TRANSITION", "Stabilization requires an unconscious 0-HP target and a committed successful Wisdom check by the source against that target", { ...context });
  }
  const combatFacts = appendFact(runtime.combatFacts, event);
  const combatantHealth = freezeMap({
    ...runtime.combatantHealth,
    [entityId]: Object.freeze({ ...prior, lifecycle: Object.freeze({ state: "stable" }) }),
  });
  return Object.freeze({ ...runtime, combatFacts, combatantHealth });
}

/**
 * Apply exactly one validated, committed event. This first reducer layer records
 * authoritative facts without interpreting opaque payload substructures.
 */
export function reduceEvent(state: CampaignProjection, event: GameEvent): CampaignProjection {
  assertReducerEventEnvelope(state, event);

  let runtime = state.runtime;
  switch (event.type) {
    case "DICE_ROLLED":
    case "CHECK_RESOLVED":
    case "CONTEST_RESOLVED":
    case "ATTACK_RESOLVED":
      runtime = updateRuntime(runtime, "resolutionFacts", event);
      break;

    case "DAMAGE_APPLIED":
    case "HEALING_APPLIED":
      runtime = reduceCombatHealthEvent(state, runtime, event);
      break;

    case "ENTITY_DEFEATED":
      runtime = updateRuntime(runtime, "combatFacts", event);
      break;

    case "ENTITY_STABILIZED":
      runtime = reduceStabilizedEvent(state, runtime, event);
      break;

    case "DEATH_SAVE_RESOLVED":
      runtime = reduceDeathSaveEvent(state, runtime, event);
      break;

    case "RESOURCE_SPENT":
    case "RESOURCE_RESTORED":
    case "REST_COMPLETED":
      runtime = updateRuntime(runtime, "resourceFacts", event);
      break;

    case "ENTITY_MOVED":
    case "ENGAGEMENT_STARTED":
    case "ENGAGEMENT_ENDED":
    case "ENCOUNTER_STARTED":
    case "TURN_STARTED":
    case "TURN_ENDED":
    case "ENCOUNTER_ENDED":
    case "CONDITION_APPLIED":
    case "CONDITION_SUPPRESSED":
    case "CONDITION_REACTIVATED":
    case "CONDITION_EXPIRED":
    case "CONDITION_REMOVED":
    case "CONCENTRATION_STARTED":
    case "CONCENTRATION_BROKEN":
    case "REACTION_WINDOW_OPENED":
    case "REACTION_WINDOW_CLOSED":
      runtime = updateRuntime(runtime, "encounterFacts", event);
      break;

    case "ITEM_GRANTED":
    case "ITEM_CONSUMED":
    case "ITEM_TRANSFERRED":
      runtime = updateRuntime(runtime, "inventoryFacts", event);
      break;

    case "LEVEL_UP_APPLIED":
      runtime = updateRuntime(runtime, "progressionFacts", event);
      break;

    case "PLAYER_EXPERIENCE_UPDATED":
    case "SESSION_MEMBER_JOINED":
    case "SESSION_MEMBER_LEFT":
      runtime = updateRuntime(runtime, "sessionFacts", event);
      break;

    case "CAMPAIGN_CONFIG_CHANGED":
    case "CONTENT_MIGRATION_APPLIED":
      runtime = updateRuntime(runtime, "configurationFacts", event);
      break;

    case "AUTHORITY_EPOCH_CHANGED":
      runtime = updateRuntime(runtime, "authorityFacts", event);
      break;

    case "SCENE_OPENED":
    case "SCENE_CLOSED":
      runtime = updateRuntime(runtime, "sceneFacts", event);
      break;

    case "BRANCH_CREATED":
      runtime = updateRuntime(runtime, "branchFacts", event);
      break;

    default:
      return assertNeverEvent(event);
  }

  const next: CampaignProjection = {
    ...state,
    headSequence: event.sequence,
    authorityEpoch: event.type === "AUTHORITY_EPOCH_CHANGED"
      ? event.payload.newEpoch : state.authorityEpoch,
    configRevision: event.type === "CAMPAIGN_CONFIG_CHANGED"
      ? event.payload.configRevision : state.configRevision,
    rulesetVersion: event.type === "CONTENT_MIGRATION_APPLIED"
      ? event.payload.toVersion : state.rulesetVersion,
    appliedEventIds: freezeMap({ ...state.appliedEventIds, [event.id]: true as const }),
    runtime,
  };
  return Object.freeze(next);
}

/**
 * Apply a committed event tail in supplied order. Reduction is local until the
 * entire tail succeeds, so callers receive either the final projection or an
 * exception—never an intermediate projection. Empty tails preserve identity.
 */
export function reduceEvents(
  initial: CampaignProjection,
  events: readonly GameEvent[],
): CampaignProjection {
  if (events.length === 0) return initial;

  let working = initial;
  for (const event of events) {
    working = reduceEvent(working, event);
  }
  return working;
}

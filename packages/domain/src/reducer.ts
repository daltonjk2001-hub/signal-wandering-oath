import { assertNeverEvent, type GameEvent, type GameEventType } from "./event";
import type { CampaignProjection, CampaignRuntimeProjection, CombatantHealthState, CombatantLifecycle, InventoryItemState, DroppedItemState } from "./projection";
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

function postureAfterLifecycle(runtime: CampaignRuntimeProjection, entityId: string, lifecycle: CombatantLifecycle): Readonly<Record<string, "standing" | "prone">> {
  const entersUnconscious = lifecycle.state === "unconscious" || lifecycle.state === "stable" || lifecycle.state === "knocked-out";
  if (!entersUnconscious || runtime.combatantPosture[entityId] === "prone") return runtime.combatantPosture;
  return freezeMap({ ...runtime.combatantPosture, [entityId]: "prone" as const });
}

function reduceProneEvent(state: CampaignProjection, runtime: CampaignRuntimeProjection, event: Extract<GameEvent, { readonly type: "PRONE_APPLIED" | "PRONE_REMOVED" }>): CampaignRuntimeProjection {
  const { entityId, sourceId, reason } = event.payload;
  const context = { eventId: event.id, eventType: event.type, campaignId: event.campaignId, branchId: event.branchId };
  if (state.entities[entityId] === undefined || state.entities[sourceId] === undefined || runtime.combatantPosture[entityId] === undefined) throw new ReducerError("UNKNOWN_REFERENCE", "Posture transition requires known source and target entities", { ...context });
  const prior = runtime.combatantPosture[entityId];
  if (event.type === "PRONE_APPLIED") {
    if (prior === "prone") throw new ReducerError("INVALID_TRANSITION", "Prone cannot be applied to a combatant already Prone", { ...context, actual: prior });
    return Object.freeze({ ...runtime, combatantPosture: freezeMap({ ...runtime.combatantPosture, [entityId]: "prone" as const }), encounterFacts: appendFact(runtime.encounterFacts, event) });
  }
  if (prior !== "prone") throw new ReducerError("INVALID_TRANSITION", "Prone can only be removed from a combatant that is Prone", { ...context, actual: prior });
  return Object.freeze({ ...runtime, combatantPosture: freezeMap({ ...runtime.combatantPosture, [entityId]: "standing" as const }), encounterFacts: appendFact(runtime.encounterFacts, event) });
}

function inventoryKey(entityId: string, itemId: string): string { return entityId + ":" + itemId; }
function dropHeldItemsOnUnconscious(runtime: CampaignRuntimeProjection, entityId: string, zoneId: string, sourceEventId: string): Pick<CampaignRuntimeProjection, "inventory" | "droppedItems"> {
  const inventory: Record<string, InventoryItemState> = { ...runtime.inventory }; const droppedItems: Record<string, DroppedItemState> = { ...runtime.droppedItems };
  for (const [key,item] of Object.entries(runtime.inventory)) { if(item.entityId!==entityId || item.heldQuantity===0) continue; const id=sourceEventId+":"+item.itemId; droppedItems[id]=Object.freeze({id,entityId,itemId:item.itemId,quantity:item.heldQuantity,zoneId,sourceEventId,reason:"unconscious"}); const remaining=item.quantity-item.heldQuantity; if(remaining===0) delete inventory[key]; else inventory[key]=Object.freeze({...item,quantity:remaining,heldQuantity:0}); }
  return {inventory:freezeMap(inventory),droppedItems:freezeMap(droppedItems)};
}
function reduceInventoryEvent(state: CampaignProjection, runtime: CampaignRuntimeProjection, event: Extract<GameEvent,{readonly type:"ITEM_GRANTED"|"ITEM_CONSUMED"|"ITEM_TRANSFERRED"|"ITEM_HELD"|"ITEM_DROPPED"}>): CampaignRuntimeProjection {
  const p=event.payload as unknown as {entityId:string;sourceId:string;fromEntityId:string;toEntityId:string;itemId:string;quantity:number;zoneId:string;reason:string}, ctx={eventId:event.id,eventType:event.type,campaignId:event.campaignId,branchId:event.branchId};
  const entity=(id:string)=>{if(state.entities[id]===undefined)throw new ReducerError("UNKNOWN_REFERENCE","Inventory event references an unknown entity",{...ctx,actual:id});};
  const inventory:Record<string,InventoryItemState>={...runtime.inventory}, dropped:Record<string,DroppedItemState>={...runtime.droppedItems};
  const set=(owner:string,item:string,qty:number,held:number)=>{const k=inventoryKey(owner,item);if(qty===0)delete inventory[k];else inventory[k]=Object.freeze({entityId:owner,itemId:item,quantity:qty,heldQuantity:held});};
  if(event.type==="ITEM_GRANTED"){entity(p.entityId);const old=inventory[inventoryKey(p.entityId,p.itemId)],qty=(old?.quantity??0)+p.quantity;if(!Number.isSafeInteger(qty))throw new ReducerError("INVALID_TRANSITION","Inventory quantity exceeds safe integer range",{...ctx});set(p.entityId,p.itemId,qty,old?.heldQuantity??0);}
  else if(event.type==="ITEM_CONSUMED"){entity(p.entityId);const old=inventory[inventoryKey(p.entityId,p.itemId)];if(!old||p.quantity>old.quantity)throw new ReducerError("INVALID_TRANSITION","Consumed quantity exceeds owned inventory",{...ctx,expected:old?.quantity??0,actual:p.quantity});const consumedHeld=Math.min(old.heldQuantity,p.quantity);set(p.entityId,p.itemId,old.quantity-p.quantity,old.heldQuantity-consumedHeld);}
  else if(event.type==="ITEM_TRANSFERRED"){entity(p.fromEntityId);entity(p.toEntityId);if(p.fromEntityId===p.toEntityId)throw new ReducerError("INVALID_TRANSITION","Cannot transfer an item to the same entity",{...ctx});const old=inventory[inventoryKey(p.fromEntityId,p.itemId)],carried=(old?.quantity??0)-(old?.heldQuantity??0);if(!old||p.quantity>carried)throw new ReducerError("INVALID_TRANSITION","Transfer quantity exceeds carried, non-held inventory",{...ctx,expected:carried,actual:p.quantity});const dest=inventory[inventoryKey(p.toEntityId,p.itemId)],qty=(dest?.quantity??0)+p.quantity;if(!Number.isSafeInteger(qty))throw new ReducerError("INVALID_TRANSITION","Inventory quantity exceeds safe integer range",{...ctx});set(p.fromEntityId,p.itemId,old.quantity-p.quantity,old.heldQuantity);set(p.toEntityId,p.itemId,qty,dest?.heldQuantity??0);}
  else if(event.type==="ITEM_HELD"){entity(p.entityId);const health=runtime.combatantHealth[p.entityId];if(health && ["unconscious","stable","knocked-out"].includes(health.lifecycle.state))throw new ReducerError("INVALID_TRANSITION","An unconscious entity cannot begin holding an item",{...ctx});const old=inventory[inventoryKey(p.entityId,p.itemId)],carried=(old?.quantity??0)-(old?.heldQuantity??0);if(!old||p.quantity>carried)throw new ReducerError("INVALID_TRANSITION","Held quantity exceeds carried inventory",{...ctx,expected:carried,actual:p.quantity});set(p.entityId,p.itemId,old.quantity,old.heldQuantity+p.quantity);}
  else {entity(p.entityId);const old=inventory[inventoryKey(p.entityId,p.itemId)];if(!old||p.quantity>old.heldQuantity)throw new ReducerError("INVALID_TRANSITION","Dropped quantity exceeds held inventory",{...ctx,expected:old?.heldQuantity??0,actual:p.quantity});if(state.zones[p.zoneId]===undefined)throw new ReducerError("UNKNOWN_REFERENCE","Dropped item zone does not exist",{...ctx,actual:p.zoneId});dropped[event.id]=Object.freeze({id:event.id,entityId:p.entityId,itemId:p.itemId,quantity:p.quantity,zoneId:p.zoneId,sourceEventId:event.id,reason:p.reason});set(p.entityId,p.itemId,old.quantity-p.quantity,old.heldQuantity-p.quantity);}
  return Object.freeze({...runtime,inventory:freezeMap(inventory),droppedItems:freezeMap(dropped),inventoryFacts:appendFact(runtime.inventoryFacts,event)});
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
    const { packets, totalAfterMitigation, hpLost, tempHpLost, critical, zeroHpOutcome, zeroHpReason, attackEventId } = event.payload;
    const packetTotal = packets.reduce((sum, packet) => sum + packet.amountAfterMitigation, 0);
    const numericValues = [totalAfterMitigation, hpLost, tempHpLost, ...packets.map((packet) => packet.amountAfterMitigation)];
    if (numericValues.some((value) => !Number.isSafeInteger(value) || value < 0) ||
        packetTotal !== totalAfterMitigation) {
      throw new ReducerError("INVALID_TRANSITION", "Damage payload amounts are invalid or inconsistent", { ...context });
    }
    const expectedTempHpLost = Math.min(prior.temporaryHitPoints, totalAfterMitigation);
    const remainingDamage = totalAfterMitigation - expectedTempHpLost;
    const expectedHpLost = zeroHpOutcome === "knocked-out" ? Math.max(0, prior.currentHitPoints - 1) : Math.min(prior.currentHitPoints, remainingDamage);
    if (tempHpLost !== expectedTempHpLost || hpLost !== expectedHpLost) {
      throw new ReducerError("INVALID_TRANSITION", "Recorded HP losses do not match the target's prior HP and temporary HP", {
        ...context, expected: expectedHpLost + expectedTempHpLost, actual: hpLost + tempHpLost,
      });
    }

    let lifecycle: CombatantHealthState["lifecycle"] = prior.lifecycle;
    let nextHp = prior.currentHitPoints - hpLost;
    if (zeroHpOutcome === "knocked-out") {
      const attack = attackEventId === undefined ? undefined : runtime.resolutionFacts[attackEventId];
      if (prior.lifecycle.state !== "active" || prior.currentHitPoints < 1 || remainingDamage < prior.currentHitPoints ||
          zeroHpReason !== "nonlethal-melee" || attack === undefined || attack.type !== "ATTACK_RESOLVED" ||
          attack.payload.attackType !== "melee" || !attack.payload.hit || attack.payload.attackerId !== sourceId ||
          attack.payload.targetId !== targetId || !event.causedByEventIds.includes(attackEventId as never)) {
        throw new ReducerError("INVALID_TRANSITION", "Nonlethal knockout requires a committed hit by a melee attack that would reduce this active target to 0 HP", { ...context, actual: attackEventId ?? "missing" });
      }
      nextHp = 1;
      lifecycle = Object.freeze({ state: "knocked-out", shortRestStartedAtEventId: event.id });
    } else if (attackEventId !== undefined || zeroHpReason === "nonlethal-melee") {
      throw new ReducerError("INVALID_TRANSITION", "Nonlethal attack metadata requires the knocked-out outcome", { ...context });
    } else if (prior.currentHitPoints === 0 && totalAfterMitigation > 0) {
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
  const combatantPosture = postureAfterLifecycle(runtime, targetId, nextHealth.lifecycle);
  const enters = ["unconscious","stable","knocked-out"].includes(nextHealth.lifecycle.state), was = ["unconscious","stable","knocked-out"].includes(prior.lifecycle.state);
  let inventory=runtime.inventory, droppedItems=runtime.droppedItems;
  const held=Object.values(runtime.inventory).some((item)=>item.entityId===targetId && item.heldQuantity>0);
  if(enters && !was && held){const zoneId=event.type==="DAMAGE_APPLIED"?event.payload.dropZoneId:undefined;if(zoneId===undefined||state.zones[zoneId]===undefined)throw new ReducerError("UNKNOWN_REFERENCE","Unconsciousness with held items requires a valid dropZoneId",{...context,actual:zoneId??"missing"});const dropped=dropHeldItemsOnUnconscious(runtime,targetId,zoneId,event.id);inventory=dropped.inventory;droppedItems=dropped.droppedItems;}
  return Object.freeze({ ...runtime, combatFacts, combatantHealth, combatantPosture, inventory, droppedItems });
}

function reduceFirstAidEvent(
  state: CampaignProjection,
  runtime: CampaignRuntimeProjection,
  event: Extract<GameEvent, { readonly type: "ENTITY_FIRST_AID_APPLIED" }>,
): CampaignRuntimeProjection {
  const { entityId, sourceId, resolutionEventId } = event.payload;
  const context = { eventId: event.id, eventType: event.type, campaignId: event.campaignId, branchId: event.branchId };
  const prior = runtime.combatantHealth[entityId];
  if (state.entities[entityId] === undefined || state.entities[sourceId] === undefined || prior === undefined) {
    throw new ReducerError("UNKNOWN_REFERENCE", "First aid requires known source and target health entities", { ...context });
  }
  if (prior.lifecycle.state !== "knocked-out" || prior.currentHitPoints !== 1) {
    throw new ReducerError("INVALID_TRANSITION", "First aid recovery applies only to a nonlethally knocked-out creature", { ...context });
  }
  const check = runtime.resolutionFacts[resolutionEventId];
  if (check === undefined || check.type !== "CHECK_RESOLVED" || check.payload.actorEntityId !== sourceId ||
      check.payload.targetEntityId !== entityId || check.payload.ability.toLowerCase() !== "wisdom" ||
      check.payload.dc !== 10 || check.payload.total < 10 || check.payload.outcome.toLowerCase() !== "success" ||
      !event.causedByEventIds.includes(resolutionEventId as never)) {
    throw new ReducerError("INVALID_TRANSITION", "First aid requires a committed successful DC 10 Wisdom check against the knocked-out target", { ...context, actual: resolutionEventId });
  }
  const combatFacts = appendFact(runtime.combatFacts, event);
  const combatantHealth = freezeMap({
    ...runtime.combatantHealth,
    [entityId]: Object.freeze({ ...prior, lifecycle: Object.freeze({ state: "active" as const }) }),
  });
  return Object.freeze({ ...runtime, combatFacts, combatantHealth });
}

function reduceRestCompletionEvent(
  runtime: CampaignRuntimeProjection,
  event: Extract<GameEvent, { readonly type: "REST_COMPLETED" }>,
): CampaignRuntimeProjection {
  const prior = runtime.combatantHealth[event.payload.entityId];
  let combatantHealth = runtime.combatantHealth;
  if (prior?.lifecycle.state === "knocked-out") {
    const startEventId = prior.lifecycle.shortRestStartedAtEventId;
    if (event.payload.restType !== "short" || event.payload.elapsedMinutes < 60 ||
        event.payload.startEventId !== startEventId || !event.causedByEventIds.includes(startEventId as never)) {
      throw new ReducerError("INVALID_TRANSITION", "Knockout recovery requires completion of the associated Short Rest", {
        eventId: event.id, eventType: event.type, actual: event.payload.startEventId ?? "missing", expected: startEventId,
      });
    }
    combatantHealth = freezeMap({
      ...runtime.combatantHealth,
      [event.payload.entityId]: Object.freeze({ ...prior, lifecycle: Object.freeze({ state: "active" as const }) }),
    });
  } else if (event.payload.startEventId !== undefined) {
    throw new ReducerError("INVALID_TRANSITION", "A rest start reference is only valid for a matching knocked-out creature", {
      eventId: event.id, eventType: event.type, actual: event.payload.startEventId,
    });
  }
  return Object.freeze({
    ...runtime,
    resourceFacts: appendFact(runtime.resourceFacts, event),
    combatantHealth,
  });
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
  const combatantPosture = postureAfterLifecycle(runtime, entityId, lifecycle);
  return Object.freeze({ ...runtime, combatFacts, combatantHealth, combatantPosture });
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

    case "ENTITY_FIRST_AID_APPLIED":
      runtime = reduceFirstAidEvent(state, runtime, event);
      break;

    case "DEATH_SAVE_RESOLVED":
      runtime = reduceDeathSaveEvent(state, runtime, event);
      break;

    case "RESOURCE_SPENT":
    case "RESOURCE_RESTORED":
      runtime = updateRuntime(runtime, "resourceFacts", event);
      break;

    case "REST_COMPLETED":
      runtime = reduceRestCompletionEvent(runtime, event);
      break;

    case "PRONE_APPLIED":
    case "PRONE_REMOVED":
      runtime = reduceProneEvent(state, runtime, event);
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
    case "ITEM_HELD":
    case "ITEM_DROPPED":
      runtime = reduceInventoryEvent(state, runtime, event);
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

import type { BranchId, CampaignId, EntityId, EventId } from "./ids";
import type { GameEvent, GameEventType } from "./event";
import type {
  Adventure, Branch, Campaign, Encounter, GameEntity, Location, Scene, World, Zone,
} from "./model";
import {
  parseAdventure, parseBranch, parseCampaign, parseEncounter, parseGameEntity,
  parseLocation, parseScene, parseWorld, parseZone, validateCampaignRelationships,
} from "./runtime-validation";

type EventOf<T extends GameEventType> = Extract<GameEvent, { readonly type: T }>;
type EventIndex<T extends GameEventType> = Readonly<Record<string, EventOf<T>>>;

export type ResolutionEvent = EventOf<
  "DICE_ROLLED" | "CHECK_RESOLVED" | "CONTEST_RESOLVED" | "ATTACK_RESOLVED"
>;
export type CombatEvent = EventOf<
  "DAMAGE_APPLIED" | "HEALING_APPLIED" | "ENTITY_DEFEATED" | "ENTITY_STABILIZED" | "ENTITY_FIRST_AID_APPLIED" | "DEATH_SAVE_RESOLVED"
>;
export type ResourceEvent = EventOf<"RESOURCE_SPENT" | "RESOURCE_RESTORED" | "REST_COMPLETED">;
export type EncounterEvent = EventOf<
  | "ENTITY_MOVED" | "ENGAGEMENT_STARTED" | "ENGAGEMENT_ENDED" | "ENCOUNTER_STARTED"
  | "TURN_STARTED" | "TURN_ENDED" | "ENCOUNTER_ENDED" | "CONDITION_APPLIED"
  | "CONDITION_SUPPRESSED" | "CONDITION_REACTIVATED" | "CONDITION_EXPIRED"
  | "CONDITION_REMOVED" | "CONCENTRATION_STARTED" | "CONCENTRATION_BROKEN"
  | "REACTION_WINDOW_OPENED" | "REACTION_WINDOW_CLOSED" | "PRONE_APPLIED" | "PRONE_REMOVED"
>;
export type InventoryEvent = EventOf<"ITEM_GRANTED" | "ITEM_CONSUMED" | "ITEM_TRANSFERRED" | "ITEM_HELD" | "ITEM_DROPPED">;
export type ProgressionEvent = EventOf<"LEVEL_UP_APPLIED">;
export type SessionEvent = EventOf<
  "PLAYER_EXPERIENCE_UPDATED" | "SESSION_MEMBER_JOINED" | "SESSION_MEMBER_LEFT"
>;
export type ConfigurationEvent = EventOf<"CAMPAIGN_CONFIG_CHANGED" | "CONTENT_MIGRATION_APPLIED">;
export type AuthorityEvent = EventOf<"AUTHORITY_EPOCH_CHANGED">;

/**
 * Runtime event-fact indexes deliberately retain typed committed facts.
 * They do not interpret opaque nested payloads or invent derived mechanics.
 */
export type ZeroHpPolicy = "death-saves" | "dies-at-zero";
export type CombatantLifecycle =
  | { readonly state: "active" }
  | { readonly state: "unconscious"; readonly deathSaveSuccesses: number; readonly deathSaveFailures: number }
  | { readonly state: "stable" }
  | { readonly state: "knocked-out"; readonly shortRestStartedAtEventId: EventId }
  | { readonly state: "dead"; readonly causeEventId: EventId };

export type CombatantPosture = "standing" | "prone";

export interface CombatantHealthState {
  readonly entityId: EntityId;
  readonly maximumHitPoints: number;
  readonly currentHitPoints: number;
  readonly temporaryHitPoints: number;
  readonly zeroHpPolicy: ZeroHpPolicy;
  readonly lifecycle: CombatantLifecycle;
}

export interface CombatantHealthBaseline extends CombatantHealthState {}

export interface InventoryItemState { readonly entityId: string; readonly itemId: string; readonly quantity: number; readonly heldQuantity: number; }
export interface DroppedItemState { readonly id: string; readonly entityId: string; readonly itemId: string; readonly quantity: number; readonly zoneId: string; readonly sourceEventId: string; readonly reason: string; }
export interface InventoryItemBaseline extends InventoryItemState {}

export interface CampaignRuntimeProjection {
  readonly resolutionFacts: EventIndex<ResolutionEvent["type"]>;
  readonly combatFacts: EventIndex<CombatEvent["type"]>;
  readonly combatantHealth: Readonly<Record<string, CombatantHealthState>>;
  readonly combatantPosture: Readonly<Record<string, CombatantPosture>>;
  readonly resourceFacts: EventIndex<ResourceEvent["type"]>;
  readonly encounterFacts: EventIndex<EncounterEvent["type"]>;
  readonly inventoryFacts: EventIndex<InventoryEvent["type"]>;
  readonly inventory: Readonly<Record<string, InventoryItemState>>;
  readonly droppedItems: Readonly<Record<string, DroppedItemState>>;
  readonly progressionFacts: EventIndex<ProgressionEvent["type"]>;
  readonly sessionFacts: EventIndex<SessionEvent["type"]>;
  readonly configurationFacts: EventIndex<ConfigurationEvent["type"]>;
  readonly authorityFacts: EventIndex<AuthorityEvent["type"]>;
  readonly sceneFacts: EventIndex<"SCENE_OPENED" | "SCENE_CLOSED">;
  readonly branchFacts: EventIndex<"BRANCH_CREATED">;
}

export interface ProjectionCheckpoint {
  readonly branchId: BranchId;
  /** Sequence represented by the supplied canonical records; may precede branch head. */
  readonly sequence: number;
  readonly authorityEpoch: number;
  readonly configRevision: number;
  readonly rulesetVersion: string;
}

export interface CampaignProjectionSeed {
  readonly campaign: Campaign;
  readonly worlds: readonly World[];
  readonly adventures: readonly Adventure[];
  readonly locations: readonly Location[];
  readonly zones: readonly Zone[];
  readonly scenes: readonly Scene[];
  readonly encounters: readonly Encounter[];
  readonly entities: readonly GameEntity[];
  readonly branches: readonly Branch[];
  readonly checkpoint: ProjectionCheckpoint;
  /** Optional checkpoint health baselines for entities in the active rules/runtime scope. */
  readonly combatantHealth?: readonly CombatantHealthBaseline[];
  /** Explicit checkpoint inventory; profile JSON is never interpreted as canonical inventory. */
  readonly inventory?: readonly InventoryItemBaseline[];
}

export interface CampaignProjection {
  readonly campaignId: CampaignId;
  readonly branchId: BranchId;
  readonly headSequence: number;
  readonly appliedEventIds: Readonly<Record<string, true>>;
  readonly authorityEpoch: number;
  readonly configRevision: number;
  readonly rulesetVersion: string;
  readonly campaign: Campaign;
  readonly worlds: Readonly<Record<string, World>>;
  readonly adventures: Readonly<Record<string, Adventure>>;
  readonly locations: Readonly<Record<string, Location>>;
  readonly zones: Readonly<Record<string, Zone>>;
  readonly scenes: Readonly<Record<string, Scene>>;
  readonly encounters: Readonly<Record<string, Encounter>>;
  readonly entities: Readonly<Record<string, GameEntity>>;
  readonly branches: Readonly<Record<string, Branch>>;
  readonly runtime: CampaignRuntimeProjection;
}

function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("INVALID_PROJECTION_SEED: " + message);
}

function uniqueIndex<T extends { readonly id: string }>(
  records: readonly T[],
  label: string,
): Readonly<Record<string, T>> {
  const result: Record<string, T> = Object.create(null) as Record<string, T>;
  for (const item of records) {
    invariant(!Object.prototype.hasOwnProperty.call(result, item.id), label + " contains duplicate id " + item.id);
    result[item.id] = item;
  }
  return result;
}

function assertExactIndex(label: string, expected: readonly string[], actual: Readonly<Record<string, unknown>>): void {
  const keys = Object.keys(actual);
  invariant(new Set(expected).size === expected.length, label + " parent index contains duplicate ids");
  invariant(keys.length === expected.length && expected.every((id) => Object.prototype.hasOwnProperty.call(actual, id)),
    label + " parent index does not exactly match supplied records");
}

function deepFreezeCopy<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    const copy = value.map((item) => deepFreezeCopy(item));
    return Object.freeze(copy) as T;
  }
  const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    copy[key] = deepFreezeCopy(child);
  }
  return Object.freeze(copy) as T;
}

function emptyRuntime(combatantHealth: Readonly<Record<string, CombatantHealthState>>, combatantPosture: Readonly<Record<string, CombatantPosture>>, inventory: Readonly<Record<string, InventoryItemState>>): CampaignRuntimeProjection {
  return Object.freeze({
    resolutionFacts: Object.freeze(Object.create(null)),
    combatFacts: Object.freeze(Object.create(null)),
    combatantHealth,
    combatantPosture,
    resourceFacts: Object.freeze(Object.create(null)),
    encounterFacts: Object.freeze(Object.create(null)),
    inventoryFacts: Object.freeze(Object.create(null)),
    inventory,
    droppedItems: Object.freeze(Object.create(null)),
    progressionFacts: Object.freeze(Object.create(null)),
    sessionFacts: Object.freeze(Object.create(null)),
    configurationFacts: Object.freeze(Object.create(null)),
    authorityFacts: Object.freeze(Object.create(null)),
    sceneFacts: Object.freeze(Object.create(null)),
    branchFacts: Object.freeze(Object.create(null)),
  });
}

/**
 * Build an immutable projection from a validated checkpoint seed.
 * All supplied records are parsed again at this boundary, copied, and deeply frozen.
 */
export function createInitialCampaignProjection(seed: CampaignProjectionSeed): CampaignProjection {
  const campaign = parseCampaign(seed.campaign);
  const worlds = seed.worlds.map(parseWorld);
  const adventures = seed.adventures.map(parseAdventure);
  const locations = seed.locations.map(parseLocation);
  const zones = seed.zones.map(parseZone);
  const scenes = seed.scenes.map(parseScene);
  const encounters = seed.encounters.map(parseEncounter);
  const entities = seed.entities.map(parseGameEntity);
  const branches = seed.branches.map(parseBranch);

  validateCampaignRelationships({ campaign, worlds, adventures });

  const worldIndex = uniqueIndex(worlds, "worlds");
  const adventureIndex = uniqueIndex(adventures, "adventures");
  const locationIndex = uniqueIndex(locations, "locations");
  const zoneIndex = uniqueIndex(zones, "zones");
  const sceneIndex = uniqueIndex(scenes, "scenes");
  const encounterIndex = uniqueIndex(encounters, "encounters");
  const entityIndex = uniqueIndex(entities.map((entity) => ({ ...entity, id: entity.identity.id })), "entities");
  const branchIndex = uniqueIndex(branches, "branches");

  assertExactIndex("campaign.worldIds", campaign.worldIds, worldIndex);
  assertExactIndex("campaign.adventureIds", campaign.adventureIds, adventureIndex);
  assertExactIndex("campaign.entityIds", campaign.entityIds, entityIndex);
  assertExactIndex("campaign.branchIds", campaign.branchIds, branchIndex);

  for (const location of locations) {
    invariant(location.campaignId === campaign.id, "location belongs to another campaign: " + location.id);
    invariant(worldIndex[location.worldId] !== undefined, "location references unknown world: " + location.id);
  }
  for (const world of worlds) {
    const children = locations.filter((item) => item.worldId === world.id);
    assertExactIndex("world.locationIds " + world.id, world.locationIds, uniqueIndex(children, "world locations"));
  }
  for (const zone of zones) {
    invariant(zone.campaignId === campaign.id, "zone belongs to another campaign: " + zone.id);
    invariant(locationIndex[zone.locationId] !== undefined, "zone references unknown location: " + zone.id);
  }
  for (const location of locations) {
    const children = zones.filter((item) => item.locationId === location.id);
    assertExactIndex("location.zoneIds " + location.id, location.zoneIds, uniqueIndex(children, "location zones"));
  }
  for (const zone of zones) {
    for (const adjacentId of zone.adjacentZoneIds) {
      const adjacent = zoneIndex[adjacentId];
      invariant(adjacent !== undefined && adjacent.locationId === zone.locationId,
        "zone adjacency must resolve within the same location: " + zone.id);
    }
  }
  for (const scene of scenes) {
    invariant(scene.campaignId === campaign.id, "scene belongs to another campaign: " + scene.id);
    invariant(adventureIndex[scene.adventureId] !== undefined, "scene references unknown adventure: " + scene.id);
    if (scene.locationId !== undefined) invariant(locationIndex[scene.locationId] !== undefined,
      "scene references unknown location: " + scene.id);
  }
  for (const adventure of adventures) {
    const children = scenes.filter((item) => item.adventureId === adventure.id);
    assertExactIndex("adventure.sceneIds " + adventure.id, adventure.sceneIds, uniqueIndex(children, "adventure scenes"));
  }
  for (const encounter of encounters) {
    invariant(encounter.campaignId === campaign.id, "encounter belongs to another campaign: " + encounter.id);
    invariant(sceneIndex[encounter.sceneId] !== undefined, "encounter references unknown scene: " + encounter.id);
    for (const participant of encounter.participants) {
      invariant(entityIndex[participant.entityId] !== undefined, "encounter references unknown entity: " + participant.entityId);
      invariant(zoneIndex[participant.zoneId] !== undefined, "encounter references unknown zone: " + participant.zoneId);
    }
  }
  for (const scene of scenes) {
    const children = encounters.filter((item) => item.sceneId === scene.id);
    assertExactIndex("scene.encounterIds " + scene.id, scene.encounterIds, uniqueIndex(children, "scene encounters"));
  }
  for (const entity of entities) {
    invariant(entity.identity.campaignId === campaign.id, "entity belongs to another campaign: " + entity.identity.id);
  }
  for (const branch of branches) {
    invariant(branch.campaignId === campaign.id, "branch belongs to another campaign: " + branch.id);
    if (branch.parentBranchId !== undefined) invariant(branchIndex[branch.parentBranchId] !== undefined,
      "branch parent is not included in the supplied branch set: " + branch.id);
  }

  const checkpoint = seed.checkpoint;
  invariant(Number.isSafeInteger(checkpoint.sequence) && checkpoint.sequence >= 0, "checkpoint sequence must be a non-negative safe integer");
  invariant(Number.isSafeInteger(checkpoint.authorityEpoch) && checkpoint.authorityEpoch >= 1, "authority epoch must be a positive safe integer");
  invariant(Number.isSafeInteger(checkpoint.configRevision) && checkpoint.configRevision >= 1, "config revision must be a positive safe integer");
  invariant(typeof checkpoint.rulesetVersion === "string" && checkpoint.rulesetVersion.length > 0,
    "ruleset version must be a non-empty string");
  const branch = branchIndex[checkpoint.branchId];
  invariant(branch !== undefined, "checkpoint branch is not in the campaign branch index");
  invariant(checkpoint.sequence <= branch.headSequence, "checkpoint sequence cannot exceed branch head");

  const healthIndex: Record<string, CombatantHealthState> = Object.create(null) as Record<string, CombatantHealthState>;
  for (const baseline of seed.combatantHealth ?? []) {
    invariant(entityIndex[baseline.entityId] !== undefined, "combat health baseline references unknown entity: " + baseline.entityId);
    invariant(!Object.prototype.hasOwnProperty.call(healthIndex, baseline.entityId), "duplicate combat health baseline: " + baseline.entityId);
    invariant(Number.isSafeInteger(baseline.maximumHitPoints) && baseline.maximumHitPoints > 0,
      "maximum hit points must be a positive safe integer: " + baseline.entityId);
    invariant(Number.isSafeInteger(baseline.currentHitPoints) && baseline.currentHitPoints >= 0 && baseline.currentHitPoints <= baseline.maximumHitPoints,
      "current hit points must be a non-negative safe integer no greater than maximum: " + baseline.entityId);
    invariant(Number.isSafeInteger(baseline.temporaryHitPoints) && baseline.temporaryHitPoints >= 0,
      "temporary hit points must be a non-negative safe integer: " + baseline.entityId);
    invariant(baseline.zeroHpPolicy === "death-saves" || baseline.zeroHpPolicy === "dies-at-zero",
      "zero HP policy must be explicit: " + baseline.entityId);
    const lifecycle = baseline.lifecycle;
    invariant(lifecycle !== undefined && typeof lifecycle === "object",
      "combat lifecycle must be explicit: " + baseline.entityId);
    if (baseline.zeroHpPolicy === "dies-at-zero" && baseline.currentHitPoints === 0 && lifecycle.state !== "dead") {
      invariant(false, "dies-at-zero combatant at 0 HP must be dead: " + baseline.entityId);
    }
    if (lifecycle.state === "active") {
      invariant(baseline.currentHitPoints > 0, "active combatant must have positive HP: " + baseline.entityId);
    } else if (lifecycle.state === "unconscious") {
      invariant(baseline.currentHitPoints === 0, "unconscious combatant must have 0 HP: " + baseline.entityId);
      invariant(Number.isSafeInteger(lifecycle.deathSaveSuccesses) && lifecycle.deathSaveSuccesses >= 0 && lifecycle.deathSaveSuccesses <= 2,
        "death-save successes must be between 0 and 2: " + baseline.entityId);
      invariant(Number.isSafeInteger(lifecycle.deathSaveFailures) && lifecycle.deathSaveFailures >= 0 && lifecycle.deathSaveFailures <= 2,
        "death-save failures must be between 0 and 2: " + baseline.entityId);
    } else if (lifecycle.state === "stable") {
      invariant(baseline.currentHitPoints === 0, "stable combatant must have 0 HP: " + baseline.entityId);
    } else if (lifecycle.state === "knocked-out") {
      invariant(baseline.currentHitPoints === 1, "knocked-out combatant must have 1 HP: " + baseline.entityId);
      invariant(lifecycle.shortRestStartedAtEventId.length > 0, "knocked-out combatant requires a Short Rest start event: " + baseline.entityId);
    } else if (lifecycle.state === "dead") {
      invariant(lifecycle.causeEventId.length > 0, "dead combatant requires a cause event: " + baseline.entityId);
    } else {
      invariant(false, "unknown combat lifecycle state: " + baseline.entityId);
    }
    healthIndex[baseline.entityId] = deepFreezeCopy({ ...baseline });
  }

  const inventoryIndex: Record<string, InventoryItemState> = Object.create(null) as Record<string, InventoryItemState>;
  for (const item of seed.inventory ?? []) {
    invariant(entityIndex[item.entityId] !== undefined, "inventory references unknown entity: " + item.entityId);
    invariant(item.itemId.length > 0, "inventory item id must be non-empty");
    invariant(Number.isSafeInteger(item.quantity) && item.quantity > 0, "inventory quantity must be a positive safe integer");
    invariant(Number.isSafeInteger(item.heldQuantity) && item.heldQuantity >= 0 && item.heldQuantity <= item.quantity, "held quantity must be between zero and total quantity");
    const key = item.entityId + ":" + item.itemId;
    invariant(inventoryIndex[key] === undefined, "duplicate inventory item stack: " + key);
    const health = healthIndex[item.entityId];
    invariant(!(health && (health.lifecycle.state === "unconscious" || health.lifecycle.state === "stable" || health.lifecycle.state === "knocked-out") && item.heldQuantity > 0), "an unconscious checkpoint entity cannot retain held items: " + item.entityId);
    inventoryIndex[key] = deepFreezeCopy(item);
  }

  const postureIndex: Record<string, CombatantPosture> = Object.create(null) as Record<string, CombatantPosture>;
  for (const entity of entities) postureIndex[entity.identity.id] = "standing";
  for (const [entityId, health] of Object.entries(healthIndex)) {
    if (health.lifecycle.state === "unconscious" || health.lifecycle.state === "stable" || health.lifecycle.state === "knocked-out") postureIndex[entityId] = "prone";
  }

  const frozenEntities: Record<string, GameEntity> = Object.create(null) as Record<string, GameEntity>;
  for (const entity of entities) frozenEntities[entity.identity.id] = deepFreezeCopy(entity);

  const projection: CampaignProjection = {
    campaignId: campaign.id,
    branchId: checkpoint.branchId,
    headSequence: checkpoint.sequence,
    appliedEventIds: Object.freeze(Object.create(null)),
    authorityEpoch: checkpoint.authorityEpoch,
    configRevision: checkpoint.configRevision,
    rulesetVersion: checkpoint.rulesetVersion,
    campaign: deepFreezeCopy(campaign),
    worlds: deepFreezeCopy(worldIndex),
    adventures: deepFreezeCopy(adventureIndex),
    locations: deepFreezeCopy(locationIndex),
    zones: deepFreezeCopy(zoneIndex),
    scenes: deepFreezeCopy(sceneIndex),
    encounters: deepFreezeCopy(encounterIndex),
    entities: deepFreezeCopy(frozenEntities),
    branches: deepFreezeCopy(branchIndex),
    runtime: emptyRuntime(deepFreezeCopy(healthIndex), deepFreezeCopy(postureIndex), deepFreezeCopy(inventoryIndex)),
  };
  return Object.freeze(projection);
}

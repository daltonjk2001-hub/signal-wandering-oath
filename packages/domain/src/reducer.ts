import { assertNeverEvent, type GameEvent, type GameEventType } from "./event";
import type { CampaignProjection, CampaignRuntimeProjection } from "./projection";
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
    case "ENTITY_DEFEATED":
    case "ENTITY_STABILIZED":
      runtime = updateRuntime(runtime, "combatFacts", event);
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

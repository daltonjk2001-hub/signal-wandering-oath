# Phase 1 — Semantic Gameplay Projection

**Document ID:** RPG-RULES-001  
**Version:** 0.8.0  
**Status:** Owner-approved design — semantic HP and core zero-HP lifecycle implemented and CI-verified; nonlethal knockout implemented and CI-verified; Unconscious effects contract implemented  
**Baseline commit reviewed:** `104963cad4bbbd1c865b099f39373934d02ae7b5`  
**Depends on:** `DOMAIN_MODEL.md`, `COMMAND_EVENT_CATALOGUE.md`, `DETERMINISTIC_REDUCERS.md`  
**Scope:** Define the first semantic runtime projection and the event facts needed to implement combat health transitions. This document does not implement command processing, attack resolution, dice generation, damage calculation, persistence, or AI.

## 1. Purpose and governing constraints

The reducer now maintains a narrow semantic HP projection for initialized combatants while retaining committed events in typed fact indexes. Other gameplay domains—including resources, encounter turns, movement, conditions, scenes, and branches—remain fact-only.

Phase 1 must turn committed mechanical facts into canonical semantic state without changing the project's authority model:

- The deterministic rules engine is the sole authority for rules validation, dice, calculations, and canonical mechanical state.
- Reducers apply already-resolved, validated event facts. They do not re-roll, recalculate, or ask AI to interpret mechanics.
- AI output is untrusted and cannot mutate the projection.
- Events are immutable, ordered, branch-scoped, and sufficient to rebuild state.
- Invalid transitions fail deterministically and expose no partial projection.
- Static entity/profile definitions and mutable encounter/campaign runtime state remain separate.
- No coordinate grid is introduced; tactical placement continues to use named zones.

## 2. Current verified baseline

Current implementation:

- `CampaignProjection` contains validated static campaign records and a `CampaignRuntimeProjection` with named event-fact indexes plus an entity-keyed semantic combat health map.
- The combat fact index retains `DAMAGE_APPLIED`, `HEALING_APPLIED`, `ENTITY_DEFEATED`, and `ENTITY_STABILIZED` events; damage and healing also update the semantic HP map.
- `DAMAGE_APPLIED` carries `sourceId`, `targetId`, typed `packets[]` (`damageType`, `amountAfterMitigation`), `totalAfterMitigation`, `hpLost`, and `tempHpLost`.
- `HEALING_APPLIED` carries `sourceId`, `targetId`, `requestedAmount`, and `hpGained`; temporary-HP changes are intentionally excluded.
- `ENTITY_DEFEATED` currently carries an opaque `defeatedState`; `ENTITY_STABILIZED` carries `entityId`, `sourceId`, and `method`.
- Entity profile `data` remains generic JSON. Combat health is instead initialized explicitly from optional checkpoint baselines.

The payload shape and initial HP projection are implemented. Defeat-state semantics remain intentionally opaque and deferred.

## 3. First semantic vertical slice

The first combat-state foundation is implemented:

1. Initialize each participating combatant's hit-point state from a validated checkpoint/seed.
2. Apply committed damage using the actual loss amounts recorded by the rules engine.
3. Apply committed healing using the actual HP gain recorded by the rules engine.
4. Reject impossible or contradictory balances and references.
5. Preserve deterministic replay, immutable inputs, and atomic batch reduction.

The first slice does **not** yet implement attack rolls, damage-type resistance/immunity/vulnerability, critical-hit calculation, death saving throws, condition lifecycle, concentration, turn scheduling, movement, opportunity attacks, or resource/inventory balances. Those require their own rules and payload contracts.

## 4. Proposed semantic runtime state

Add a typed entity-keyed slice to `CampaignRuntimeProjection`:

```ts
interface CombatantHealthState {
  readonly entityId: EntityId;
  readonly maximumHitPoints: number;
  readonly currentHitPoints: number;
  readonly temporaryHitPoints: number;
}

interface CampaignRuntimeProjection {
  // Existing fact indexes remain available for audit/replay.
  readonly combatFacts: EventIndex<CombatEvent>;
  // New semantic state, keyed by EntityId.
  readonly combatantHealth: Readonly<Record<string, CombatantHealthState>>;
}
```

The implemented `CombatantHealthState` currently contains only HP maximum/current/temporary values. Defeat and stabilization fields are intentionally omitted until their lifecycle semantics are approved.

### 4.1 Ownership and initialization

- The entity's profile remains the source of static character/creature definition data; current HP is runtime state, not a mutable edit to profile JSON.
- The initial projection seed must supply a validated combat baseline for each entity that is in scope for the combat projection. Do not guess a maximum HP from untyped profile data.
- A combat baseline must identify the entity and provide maximum, current, and temporary HP at the checkpoint.
- Validate integer, finite, non-negative values; maximum HP must be positive; current HP must not exceed maximum HP. Temporary HP is non-negative and is tracked separately from current HP.
- Reject duplicate combat baselines and baselines for unknown entities.
- Do not require every campaign entity to have combat state; entities outside the active rules/runtime scope may be absent.
- Snapshot/persistence work must later serialize this semantic slice with the same checkpoint sequence. This document does not claim that persistence exists.

### 4.2 Health invariants

- (0 \le currentHitPoints \le maximumHitPoints).
- (temporaryHitPoints \ge 0).
- Maximum HP is stable during this first slice. Level-up, maximum-HP changes, and effects that alter maximum HP are deferred.
- Damage and healing events must reference an existing combatant health state.
- Event amounts and recorded actual deltas must be non-negative integers.
- A reducer never invents a damage amount, healing amount, mitigation result, or temporary-HP replacement rule.
- Damage/healing transitions must be validated against the prior state and the authoritative actual deltas carried by the event.
- A failed transition leaves the original projection and all prior facts unchanged.

## 5. Event contract gaps to close before implementation

### 5.1 `DAMAGE_APPLIED`

The closed payload uses the following validation rules:

| Field | Required semantic contract |
|---|---|
| `sourceId` | Existing source entity, or a documented non-entity source representation. The current required EntityId-like string is not enough to represent environmental damage cleanly. |
| `targetId` | Existing combatant with initialized health state. |
| `packets[]` | Typed packet records with `damageType` and non-negative integer `amountAfterMitigation`; packet amounts must sum to `totalAfterMitigation`. The damage-type catalogue and mitigation calculation remain rules-engine concerns. |
| `totalAfterMitigation` | Non-negative integer sum of packet amounts after rules-engine mitigation and before applying actual HP/temp-HP losses. |
| `hpLost` | Actual non-negative integer reduction to current HP. |
| `tempHpLost` | Actual non-negative integer reduction to temporary HP. |

Reducer checks for the initial slice:
- `tempHpLost` must equal the lesser of prior temporary HP and `totalAfterMitigation`.
- `hpLost` must equal the lesser of prior current HP and the remaining damage after temporary HP is consumed.
- The reducer validates and applies the authoritative post-mitigation amount; it does not recalculate damage-type mitigation.
- Excess damage beyond available temporary/current HP is not applied to either balance.
- The event does not silently create a defeated/dead state; lifecycle semantics remain deferred.

### 5.2 `HEALING_APPLIED`

- `requestedAmount` and `hpGained` must be non-negative integers.
- `hpGained` is the actual current-HP increase, not the requested amount.
- The reducer requires `hpGained` to equal the lesser of `requestedAmount` and available HP capacity.
- Temporary HP is not part of this event. A dedicated temporary-HP event contract is deferred until its replacement/grant semantics are separately specified.
- Temporary HP granting/replacement should be a distinct explicit event or a precisely typed healing sub-contract; do not treat temporary HP as ordinary healing by assumption.

### 5.3 `ENTITY_DEFEATED` and `ENTITY_STABILIZED`

- Replace opaque `defeatedState` with a versioned, discriminated lifecycle payload before using it in semantic state.
- Define whether “defeated” means at 0 HP, unconscious, dead, incapacitated, or a rules-profile-specific state. These are not interchangeable.
- Define the legal transition into and out of defeat/stabilization, including the source/cause reference and whether the entity is a player character or another creature.
- Do not infer death-saving-throw state or stable-at-0-HP semantics from the current event names.
- For the first health slice, these events may remain audit facts while the semantic defeat/stabilization fields are deferred.

## 6. Validation and reducer behavior

Before a health event is applied, the reducer must:

1. Pass the existing common event-envelope guards.
2. Resolve the target entity and health state in the same campaign projection.
3. Validate all event-specific numeric constraints.
4. Validate the transition against the prior health state.
5. Construct a new immutable health map and append the immutable fact.
6. Advance the event sequence and applied-event identity only after the full transition succeeds.

The reducer must reject missing targets, missing health baselines, impossible losses/gains, duplicate identities, and contradictory state. Use stable reducer error codes; prefer `UNKNOWN_REFERENCE` for missing entity/health references, `INVALID_TRANSITION` for impossible lifecycle/balance transitions, and `INVARIANT_VIOLATION` for contradictory payload values.

Batch reduction remains ordered and fail-fast. If any event in a batch fails, callers receive no partial projection.

## 7. Proposed implementation sequence

1. [x] Owner approval of the semantic health contract and first-slice boundaries.
2. [x] Close typed damage packet and healing payload schemas.
3. [x] Seed semantic health state from validated checkpoint baselines.
4. [x] Implement deterministic damage/healing reducers.
5. [x] Add adversarial transition tests for baseline validation, damage/temp-HP arithmetic, healing caps, missing references, contradictory deltas, immutability, and batch atomicity.
6. [ ] Verify exact final commit in CI.

Only after this slice is verified should Phase 1 proceed to defeat/stabilization semantics, encounter turn lifecycle, movement/engagement, conditions/concentration, resources, and inventory.

## 8. Acceptance criteria for this design task

- [x] Current reducer and event-contract limitations are recorded from the verified repository baseline.
- [x] A first semantic vertical slice is bounded to combat health initialization, damage, and healing.
- [x] Static profile data is separated from mutable runtime health state.
- [x] No HP maximum or lifecycle semantics are inferred from opaque JSON.
- [x] Event payload ambiguities and required schema closures are identified.
- [x] Owner approves the semantic health state and first-slice boundaries (2026-12-01).
- [x] Typed damage packet and healing payload schemas are implemented and tested.
- [ ] Semantic health seed and reducers are implemented and CI-verified.

## 9. Explicit deferrals

This design does not implement the complete 2024 rules engine. It does not define attack resolution, damage-type rules, critical hits, cover, range, opportunity attacks, death saves, conditions, concentration, initiative, turns, movement, resource recovery, inventory, or character advancement. Each requires a dedicated rules contract grounded in the approved rules profile and licensing-safe source material.

It also does not change the AI Director contract, persistence architecture, campaign schema, or multiplayer authority model.


## 10. Owner approval and schema refinement record

The project owner approved this design on 2026-12-01. The first schema refinement is implemented in the domain contracts:

- `DamagePacket` is `{ damageType: string; amountAfterMitigation: number }`.
- Packet amounts and `totalAfterMitigation`, `hpLost`, and `tempHpLost` are non-negative safe integers.
- The sum of packet `amountAfterMitigation` values must equal `totalAfterMitigation`.
- `HEALING_APPLIED.hpGained` is a non-negative safe integer and cannot exceed `requestedAmount`.
- The ambiguous `HEALING_APPLIED.tempHpChanged` field has been removed. Temporary-HP granting/replacement is not yet modelled.
- Defeat and stabilization payloads remain audit-only until their lifecycle semantics are separately approved.

The semantic HP initialization and damage/healing reduction are now implemented. The exact final commit still requires CI verification.


## 12. Verified implementation checkpoint

The exact implementation commit `0ebe3972900db5c0ab0e7c44fe4e4da02cc4006b` passed GitHub Actions run [#46692768048](https://github.com/daltonjk2001-hub/signal-wandering-oath/actions/runs/46692768048). Strict TypeScript checking and all contract tests passed. The following documentation-only update records that checkpoint; it does not alter the verified implementation.


## 10. Phase 1 zero-HP lifecycle extension

The semantic health projection now includes explicit `zeroHpPolicy` and lifecycle state. `DAMAGE_APPLIED` applies the zero-HP outcome atomically with HP/temp-HP loss; `DEATH_SAVE_RESOLVED` applies death-save counters and natural 1/20 behavior from a causally referenced committed d20 roll; `ENTITY_STABILIZED` applies Stable from a causally referenced successful DC 10 Wisdom check. Healing that restores HP returns the entity to Active. The implementation and tests are recorded in `ZERO_HP_LIFECYCLE.md`.

Nonlethal melee knockout/Short Rest, full Unconscious condition effects, Stable recovery timer, turn scheduling, maximum HP reaching 0, and resurrection remain deferred.


## 11. Verified lifecycle checkpoint

The semantic HP and core zero-HP lifecycle implementation passed strict TypeScript checking and all contract tests on commit `a0634c26f79188f551050e5324d91cc4f06ebcd0` (GitHub Actions run #46694800344).


## 12. Nonlethal knockout projection

The health lifecycle now distinguishes `knocked-out` at 1 HP from 0-HP `unconscious` and `stable`. A committed successful melee attack can authorize `DAMAGE_APPLIED.zeroHpOutcome = "knocked-out"`; the reducer verifies the attack reference and records the knockout event as the Short Rest start. Successful first aid, healing that restores any HP, or the matching completed Short Rest returns the lifecycle to Active without granting HP from the recovery event itself. See `ZERO_HP_LIFECYCLE.md` for the event contract and explicit deferrals.


## 13. Verified nonlethal knockout checkpoint

The semantic knockout lifecycle and recovery reducers passed strict TypeScript checking and the full contract suite on commit `bfa66081e78a648f36e13e385b4a19fc4e7dcbbd` (GitHub Actions run #46696243833).


## 14. Unconscious condition effects contract

The domain package now exposes an immutable 2024 Unconscious condition effect descriptor and a lifecycle adapter. The descriptor includes the inherited Incapacitated effects, Prone and held-item drop consequences, Speed 0, Advantage on attacks against the target, automatic failure of Strength/Dexterity saves, automatic Critical Hits on hits from within 5 feet, unawareness, and the rule that Prone remains after Unconscious ends.

The lifecycle adapter maps the existing `unconscious`, `stable`, and `knocked-out` states to this effect descriptor. It does not infer condition state from entity identity or narrative.

This is a typed condition contract, not a complete condition engine or end-to-end gameplay integration. Inventory drops, persistent Prone posture, concentration-record mutation, and actual attack/save/initiative resolution remain deferred until their owning semantic projections and rules pipeline are implemented.


## 17. Canonical Prone posture slice

The runtime projection maintains an immutable posture index (standing or prone) for campaign entities. Checkpoint construction initializes posture to Standing, except combatants whose checkpoint health lifecycle is Unconscious, Stable, or knocked-out; those begin Prone. A committed health transition into any of those lifecycle states also enters Prone in the same reducer transition. Recovery through healing, first aid, Short Rest completion, or a natural-20 Death Save does not automatically stand the combatant up.

PRONE_APPLIED and PRONE_REMOVED are typed committed events. Both validate source and target references and a non-empty reason. Applying Prone to an already Prone entity and removing it from a non-Prone entity are rejected. Removing Prone is an explicit state transition; it is not inferred from ending Unconscious. Posture is immutable and replayed from the event ledger. This slice does not calculate the movement cost to stand, movement availability, or other Prone effects.


## 18. Canonical inventory and held-item drop slice

Inventory is a typed runtime projection initialized only from explicit checkpoint inventory baselines; profile JSON is never interpreted as canonical inventory. Each entity/item stack records total quantity and held quantity. Grants add carried quantity; consumption may use carried or held quantity (held quantity is consumed first); transfer may use only carried (non-held) quantity; holding moves quantity from carried to held. An entity already Unconscious cannot begin holding an item. Event quantities are positive safe integers and held quantity cannot exceed total quantity.

When a committed health transition enters Unconscious, Stable, or knocked-out from a lifecycle without Unconscious, every held stack is dropped deterministically in the same projection transition. `DAMAGE_APPLIED.dropZoneId` identifies the authoritative campaign zone and must resolve whenever held items need to be dropped. Each dropped-item record preserves item, quantity, former owner, zone, cause event, and reason. Recovery does not reclaim dropped items. `ITEM_DROPPED` also supports explicit drops of held quantities into a validated zone. This slice does not implement item definitions, equipment slots, encumbrance, or pickup.

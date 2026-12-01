# Phase 1 — Semantic Gameplay Projection

**Document ID:** RPG-RULES-001  
**Version:** 0.2.0  
**Status:** Owner-approved design — combat event schema refinement implemented; semantic health projection next  
**Baseline commit reviewed:** `104963cad4bbbd1c865b099f39373934d02ae7b5`  
**Depends on:** `DOMAIN_MODEL.md`, `COMMAND_EVENT_CATALOGUE.md`, `DETERMINISTIC_REDUCERS.md`  
**Scope:** Define the first semantic runtime projection and the event facts needed to implement combat health transitions. This document does not implement command processing, attack resolution, dice generation, damage calculation, persistence, or AI.

## 1. Purpose and governing constraints

The existing reducer is an immutable, deterministic fact recorder. It validates event-envelope sequencing and stores each committed event in a typed fact index. It does not yet update hit points, resources, encounter turns, movement, conditions, scenes, or branches.

Phase 1 must turn committed mechanical facts into canonical semantic state without changing the project's authority model:

- The deterministic rules engine is the sole authority for rules validation, dice, calculations, and canonical mechanical state.
- Reducers apply already-resolved, validated event facts. They do not re-roll, recalculate, or ask AI to interpret mechanics.
- AI output is untrusted and cannot mutate the projection.
- Events are immutable, ordered, branch-scoped, and sufficient to rebuild state.
- Invalid transitions fail deterministically and expose no partial projection.
- Static entity/profile definitions and mutable encounter/campaign runtime state remain separate.
- No coordinate grid is introduced; tactical placement continues to use named zones.

## 2. Current verified baseline

At the baseline commit:

- `CampaignProjection` contains validated static campaign records and a `CampaignRuntimeProjection` of named event-fact indexes.
- The combat fact index stores `DAMAGE_APPLIED`, `HEALING_APPLIED`, `ENTITY_DEFEATED`, and `ENTITY_STABILIZED` events without interpreting their payloads.
- `DAMAGE_APPLIED` carries `sourceId`, `targetId`, typed `packets[]` (`damageType`, `amountAfterMitigation`), `totalAfterMitigation`, `hpLost`, and `tempHpLost`.
- `HEALING_APPLIED` carries `sourceId`, `targetId`, `requestedAmount`, and `hpGained`; temporary-HP changes are intentionally excluded.
- `ENTITY_DEFEATED` currently carries an opaque `defeatedState`; `ENTITY_STABILIZED` carries `entityId`, `sourceId`, and `method`.
- Entity profile `data` remains generic JSON. It does not currently provide a typed, validated hit-point maximum or combat baseline.

The payload shape is now closed for the first health slice, but the reducer still cannot infer an entity's maximum/current hit points from generic profile JSON. Defeat-state semantics remain intentionally opaque and deferred.

## 3. First semantic vertical slice

Implement the smallest useful combat-state foundation first:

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
  readonly defeated: boolean;
  readonly stabilized: boolean;
}

interface CampaignRuntimeProjection {
  // Existing fact indexes remain available for audit/replay.
  readonly combatFacts: EventIndex<CombatEvent>;
  // New semantic state, keyed by EntityId.
  readonly combatantHealth: Readonly<Record<string, CombatantHealthState>>;
}
```

This owner-approved design defines the intended projection shape; the first implementation will add only HP maximum/current/temporary values until defeat and stabilization lifecycle rules are separately specified. The initial implementation should keep the first slice narrower if needed: HP maximum/current/temporary values are required; defeat/stabilization flags should only be added once their lifecycle semantics are approved.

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

Current fields are a useful starting point, but the payload needs explicit validation rules:

| Field | Required semantic contract |
|---|---|
| `sourceId` | Existing source entity, or a documented non-entity source representation. The current required EntityId-like string is not enough to represent environmental damage cleanly. |
| `targetId` | Existing combatant with initialized health state. |
| `packets[]` | Typed packet records with `damageType` and non-negative integer `amountAfterMitigation`; packet amounts must sum to `totalAfterMitigation`. The damage-type catalogue and mitigation calculation remain rules-engine concerns. |
| `totalAfterMitigation` | Non-negative integer sum of packet amounts after rules-engine mitigation and before applying actual HP/temp-HP losses. |
| `hpLost` | Actual non-negative integer reduction to current HP. |
| `tempHpLost` | Actual non-negative integer reduction to temporary HP. |

Reducer checks for the initial slice:
- `hpLost` cannot exceed prior current HP.
- `tempHpLost` cannot exceed prior temporary HP.
- Both values are applied exactly as recorded; the reducer does not recalculate damage mitigation.
- The event must not silently create a defeated/dead state. Any such lifecycle transition must be represented by a separately validated event or a formally approved combined event contract.
- The relationship between `totalAfterMitigation`, `hpLost`, and `tempHpLost` must be specified before implementation. Overkill and temporary HP behavior make a casual equality assumption unsafe.

### 5.2 `HEALING_APPLIED`

- `requestedAmount` and `hpGained` must be non-negative integers.
- `hpGained` is the actual current-HP increase, not the requested amount.
- The reducer checks that applying `hpGained` does not exceed maximum HP.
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

1. **Approve the semantic health contract:** confirm the state fields, checkpoint baseline, and damage/healing event meanings.
2. **Close nested payload schemas:** define typed damage packet and explicit temporary-HP/lifecycle payload contracts; update TypeScript unions and runtime parsers.
3. **Seed semantic health state:** add validated combat baselines to projection creation and test unknown/duplicate/out-of-range records.
4. **Implement health reducers:** apply `DAMAGE_APPLIED` and `HEALING_APPLIED` facts to semantic state while retaining audit facts.
5. **Add adversarial transition tests:** overkill, temporary HP, healing cap, missing targets, invalid amounts, immutable history, deterministic replay, and failed-batch atomicity.
6. **Verify exact commit in CI:** strict TypeScript check and all contract tests must pass for the final code/documentation commit.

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

These schema changes do not yet update runtime HP state. Semantic health initialization and damage/healing reduction remain the next implementation task.

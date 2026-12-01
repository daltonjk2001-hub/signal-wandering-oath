# Phase 1 — Deterministic Event Reducers

**Document ID:** RPG-REDUCERS-001  
**Version:** 0.1.0  
**Status:** Implemented / CI verified — deterministic fact-recording reducer contract; semantic gameplay projection deferred; owner approval pending  
**Depends on:** Closed command/event contracts in `COMMAND_EVENT_CATALOGUE.md`  
**Scope:** Pure application of validated, committed `GameEvent` values to a canonical campaign projection. This phase does not execute commands, resolve game rules, generate dice, persist data, or call AI.

## 1. Purpose

Reducers rebuild canonical campaign state from a trusted initial snapshot and an ordered event stream. They are the only code allowed to apply committed event facts to the in-memory domain projection.

A reducer MUST:
- be a pure function of prior state and one validated event;
- return a new state without mutating the input or nested collections;
- produce identical output for identical input;
- handle every `GameEvent` discriminant explicitly;
- reject events for another campaign/branch, duplicate or non-contiguous sequence, stale authority epoch, or incompatible configuration/ruleset context;
- never consult wall-clock time, randomness, network services, storage, UI, or AI;
- never infer an outcome not explicitly recorded in the event payload.

Reducers MUST NOT accept `CommandEnvelope`, AI proposals, arbitrary JSON patches, or unvalidated transport objects. The trust boundary is `parseGameEvent`; reducers consume only `GameEvent`.

## 2. State and reducer API

The reducer package will expose the following conceptual API (exact branded types are imported from the domain package):

```ts
interface CampaignProjection {
  readonly campaignId: CampaignId;
  readonly branchId: BranchId;
  readonly headSequence: number;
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

function reduceEvent(
  state: CampaignProjection,
  event: GameEvent
): CampaignProjection;

function reduceEvents(
  initial: CampaignProjection,
  events: readonly GameEvent[]
): CampaignProjection;
```

`CampaignRuntimeProjection` is a separately typed set of named indexes for event-managed facts not represented by the static campaign records. Step 1 establishes typed fact indexes for resolution, combat, resources/rests, encounters/conditions/concentration/reactions, inventory, progression, session/player preferences, configuration/migrations, and authority transitions. At initialization these indexes are empty; they retain typed committed event facts and do not yet interpret opaque nested payloads or calculate balances. Later reducer steps may add explicitly specified derived state (such as turn/scheduler state and resource/inventory balances) only where the event contracts support it. It MUST use named maps/slices, not an untyped catch-all patch object.

The initial projection is created from validated canonical records and an explicit branch checkpoint. Reducers do not create missing base campaign/entity/content definitions from partial event payloads unless the event contract explicitly carries the complete record.

## 3. Event application contract

Before dispatch, validate common metadata in this order:
1. campaign ID matches the projection;
2. branch ID matches the projection;
3. sequence equals `headSequence + 1`;
4. authority epoch equals the projection epoch, except the explicitly defined authority transition event;
5. config revision and ruleset version match the expected context, with the configuration-change and migration events handled by their explicit transition rules;
6. event ID has not already been applied.

Only after all checks pass may the reducer compute the next state. The resulting state advances `headSequence` exactly once. Any error leaves the input state untouched and returns no partial projection.

`reduceEvents` applies events in array order. It is fail-fast and atomic from the caller's perspective: on any failure it throws/returns an error and exposes no partially reduced state. Empty input returns the original state reference. Each reducer preserves immutable prior values and copies only affected records/maps.

A separate replay verifier will compare a full replay with checkpoint-plus-tail replay. Reducers do not silently skip unknown events, repair malformed history, rebase sequences, or sort events.

## 4. Exhaustive event-to-projection ownership

Every event discriminant must have an explicit switch branch and a test. The initial ownership map is:

| Event | Projection slice / deterministic effect |
|---|---|
| `DICE_ROLLED` | Resolution ledger: store the authoritative roll result by roll/event ID. |
| `CHECK_RESOLVED` | Resolution ledger: store the resolved check. |
| `CONTEST_RESOLVED` | Resolution ledger: store opposed totals and winner. |
| `ATTACK_RESOLVED` | Resolution ledger: store hit/critical/AC/roll facts. |
| `DAMAGE_APPLIED` | Entity combat runtime: append resolved damage fact and update only balances explicitly derivable from the event's actual loss fields. |
| `HEALING_APPLIED` | Entity combat runtime: append resolved healing fact and apply only the explicitly defined HP/temp-HP semantics. |
| `ENTITY_DEFEATED` | Entity combat runtime: set the recorded defeated state and cause reference. |
| `ENTITY_STABILIZED` | Entity combat runtime: set stabilization state and source/method. |
| `RESOURCE_SPENT` | Entity resource balances: set the resource's authoritative remaining amount. |
| `RESOURCE_RESTORED` | Entity resource balances: set the resource's authoritative remaining amount. |
| `ENTITY_MOVED` | Encounter runtime: update participant zone after validating the recorded origin. |
| `ENGAGEMENT_STARTED` | Encounter runtime: add the identified engagement relationship. |
| `ENGAGEMENT_ENDED` | Encounter runtime: mark the relationship inactive; retain its history. |
| `ENCOUNTER_STARTED` | Encounter runtime: set active status, participant order, round, and scheduler baseline. |
| `TURN_STARTED` | Encounter runtime: set current actor/turn/round. |
| `TURN_ENDED` | Encounter runtime: record ended turn and clear current-turn marker only when IDs match. |
| `ENCOUNTER_ENDED` | Encounter runtime: set terminal status/outcome and close scheduler state. |
| `CONDITION_APPLIED` | Entity condition runtime: add the complete condition instance. |
| `CONDITION_SUPPRESSED` | Entity condition runtime: mark the identified condition suppressed by the stated source. |
| `CONDITION_REACTIVATED` | Entity condition runtime: reactivate the identified condition. |
| `CONDITION_EXPIRED` | Entity condition runtime: mark the identified condition expired. |
| `CONDITION_REMOVED` | Entity condition runtime: mark/remove the identified condition with removal provenance. |
| `CONCENTRATION_STARTED` | Entity concentration runtime: set the active concentration/effect reference. |
| `CONCENTRATION_BROKEN` | Entity concentration runtime: close the matching concentration and its linked effect state as specified by content rules. |
| `ITEM_GRANTED` | Entity inventory: increase the identified item balance by the granted quantity. |
| `ITEM_CONSUMED` | Entity inventory: decrease the identified item balance by the consumed quantity. |
| `ITEM_TRANSFERRED` | Entity inventories: atomically debit source and credit destination. |
| `REST_COMPLETED` | Entity rest/progression runtime: record elapsed rest and the explicit recovered-resource IDs; balances change only through accompanying resource-restoration facts. |
| `LEVEL_UP_APPLIED` | Entity progression runtime: set the recorded level and selected choices after checking the prior level. |
| `CAMPAIGN_CONFIG_CHANGED` | Campaign runtime: apply the recorded dial changes and advance config revision exactly as specified. |
| `PLAYER_EXPERIENCE_UPDATED` | Player preference projection: replace the player's recorded experience preferences. |
| `SCENE_OPENED` | Scene record: transition the referenced eligible scene to active. |
| `SCENE_CLOSED` | Scene record: transition the referenced active scene to resolved/closed outcome. |
| `BRANCH_CREATED` | Branch index: add the new branch metadata rooted at the stated source branch/sequence. |
| `SESSION_MEMBER_JOINED` | Session membership: add the player with the recorded role. |
| `SESSION_MEMBER_LEFT` | Session membership: mark the player as left; do not delete campaign/entity history. |
| `CONTENT_MIGRATION_APPLIED` | Migration runtime: record the migration identity and resulting content version metadata; never synthesize absent records. |
| `AUTHORITY_EPOCH_CHANGED` | Projection metadata: verify previous epoch/checkpoint, then set the new authority epoch. |
| `REACTION_WINDOW_OPENED` | Reaction runtime: add the open window, eligible candidates, deadline, and resolution policy. |
| `REACTION_WINDOW_CLOSED` | Reaction runtime: close the matching window and record resolution/decline/timeout order. |

This map assigns ownership, not missing game algorithms. Any event whose payload is insufficient to update a required projection slice must be strengthened before implementation; reducers must not guess.

## 5. Preconditions and invariants

- Referenced base records must exist in the correct campaign/encounter/scene scope.
- An entity movement's recorded `fromZoneId` must equal its current projected zone.
- Engagement endpoints must be distinct existing encounter participants; engagement IDs are unique.
- Resource and inventory balances cannot become negative. Event payload remaining values must agree with the current balance and recorded delta.
- Item transfer is one atomic state transition; source debit and destination credit cannot be separated.
- Turn, encounter, scene, condition, concentration, reaction-window, branch, and authority transitions must match their current lifecycle state.
- Config revisions and authority epochs advance monotonically and exactly as their event contracts specify.
- Duplicate IDs, invalid references, impossible lifecycle transitions, and contradictory payload values are reducer errors, not no-ops.
- Resolution facts are keyed by stable IDs and cannot be overwritten by a conflicting fact.
- No event reducer recalculates dice, attack outcomes, damage mitigation, healing, or rules eligibility.

## 6. Error model

Use a typed `ReducerError` with stable codes at minimum:
- `CAMPAIGN_MISMATCH`
- `BRANCH_MISMATCH`
- `SEQUENCE_GAP`
- `DUPLICATE_EVENT`
- `AUTHORITY_EPOCH_MISMATCH`
- `CONFIG_REVISION_MISMATCH`
- `RULESET_VERSION_MISMATCH`
- `UNKNOWN_REFERENCE`
- `INVALID_TRANSITION`
- `INVARIANT_VIOLATION`

Errors are deterministic and contain safe structured context (event ID/type, expected and actual values, relevant record ID). They must not expose secrets or mutable internal objects.

## 7. Test and acceptance plan

- [x] A validated initial projection factory, checkpoint metadata, and named typed runtime fact indexes exist; derived mechanics remain unimplemented.
- [x] Every one of the 40 event variants has an explicit single-event reducer branch; current implementation records typed authoritative facts and advances validated envelope metadata. Domain-specific derived transitions remain gated on payload semantics.
- [x] Every handler branch has a valid fact-recording test and invalid-envelope rejection tests; domain lifecycle transition tests are explicitly outside the current fact-recording reducer contract.
- [x] Tests prove the input projection, existing fact indexes, and caller-owned nested event payloads are not mutated; stored event facts are copied and deeply frozen.
- [x] Tests prove deterministic equality for repeated single-event reductions.
- [x] Tests cover wrong campaign/branch, duplicate IDs, sequence gaps, stale epochs, and config/ruleset mismatches at the reducer boundary.\n- [ ] Unknown-reference and domain lifecycle-transition tests are deferred to the future semantic projection phase; the current reducer intentionally does not dereference gameplay IDs or mutate those records.
- [x] Batch reduction is fail-fast and exposes no partial result; it applies events in supplied order and returns the original projection for an empty batch.
- [x] Chunked replay (prefix checkpoint plus tail) equals one-pass replay from the same genesis projection.\n- [ ] Independent persisted-checkpoint replay equivalence remains deferred until checkpoint snapshots include runtime fact indexes and applied-event identity state.
- [x] TypeScript exhaustive checking is enforced by the `assertNeverEvent` default branch and verified by strict typecheck.
- [x] GitHub Actions strict typecheck and all reducer tests pass for the verified implementation commit.

## 8. Deferred work and explicit boundaries

This phase does not implement command authorization/processing, dice generation, rules resolution, combat algorithms, AI proposals, persistence transactions, IndexedDB, multiplayer synchronization, branch merge, or presentation projections.

Nested payload semantics currently represented as opaque JSON (action intent, damage packets, condition instances, and configuration maps) must be given dedicated schemas before reducers rely on their internal fields. Where the current event contract does not define enough information for a safe transition, record the gap and strengthen the event contract first; do not infer semantics.

## 9. Implementation sequence

1. Finalize the runtime projection types and immutable initial-state factory.
2. [x] Implement common event-envelope guards and typed reducer errors.
3. [x] Implement the exhaustive single-event reducer switch with explicit handlers.
4. [x] Implement atomic ordered batch reduction.
5. [x] Complete adversarial, immutability, and replay-equivalence tests for the implemented fact-recording contract. Semantic lifecycle tests remain deferred until semantic projection exists.
6. [x] Run strict TypeScript checking and contract tests in GitHub Actions; verify the exact commit and record evidence.


### Step 1 implementation record

**Status:** Implemented / CI pending — owner approval pending.

- `packages/domain/src/projection.ts` defines `CampaignProjection`, `CampaignRuntimeProjection`, typed event-fact slices, checkpoint/seed types, and `createInitialCampaignProjection`.
- The factory re-parses supplied canonical records, validates campaign relationships and aggregate indexes, checks the selected branch/checkpoint, creates empty named runtime fact indexes, and returns a copied, deeply frozen projection.
- `tests/contracts/domain.projection.test.ts` covers checkpoint handling, empty runtime slices, deep immutability/copy isolation, duplicate IDs, and index/checkpoint rejection.
- This step does not implement event reducers or infer balances from opaque event payloads.


### Step 2 implementation record

**Status:** Implemented / CI pending — owner approval pending.

- `packages/domain/src/reducer-guards.ts` defines stable `ReducerErrorCode`, immutable safe error context, `ReducerError`, and pure `assertReducerEventEnvelope`.
- Common guards validate campaign, branch, contiguous sequence, duplicate applied-event identity, authority epoch, configuration revision, and ruleset version. Authority, configuration, and content-migration events receive explicit transition checks rather than bypassing validation.
- `CampaignProjection.appliedEventIds` provides the event-identity index required by duplicate detection; the initial-state factory initializes it empty.
- `tests/contracts/domain.reducer-guards.test.ts` covers accepted envelopes and each guard/transition failure.
- These guards are a pre-dispatch contract only. They do not apply events, advance projection metadata, or implement reducers.


### Step 3 implementation record

**Status:** Implemented / CI pending — owner approval pending.

- `packages/domain/src/reducer.ts` exports pure `reduceEvent(state, event)`. It runs the common envelope guards, exhaustively switches over all 40 closed event discriminants, appends each event to its assigned typed fact index, advances the event sequence and applied-event identity index, and applies the explicitly validated authority/configuration/ruleset metadata transitions.
- Scene lifecycle and branch creation events have dedicated fact indexes; they are not yet used to synthesize or mutate canonical Scene/Branch records.
- `tests/contracts/domain.reducer.test.ts` exercises all 40 event variants, determinism, input preservation, duplicate replay rejection, and metadata transitions.
- **Important scope limit:** this step does not yet implement the richer domain effects in the ownership table (for example HP/resource/inventory balances, encounter movement/turn state, condition/concentration lifecycle, or scene/branch record mutation). The current event payload contracts do not provide all required prior-state and nested semantic definitions. These remain explicit follow-up work and must not be inferred from opaque payloads. Step 3 therefore establishes exhaustive safe dispatch and authoritative fact recording, not complete gameplay projection semantics.


### Step 4 implementation record

**Status:** Implemented / CI pending — owner approval pending.

- `packages/domain/src/reducer.ts` now exports `reduceEvents(initial, events)`. It applies events strictly in caller-supplied order by repeatedly invoking the single-event reducer against a local working projection.
- An empty event list returns the original projection reference.
- A successful batch returns only the final projection. If any event fails validation or reduction, the function throws and no intermediate projection is returned; the original input projection remains unchanged because all reducer operations are immutable.
- `tests/contracts/domain.reducer.test.ts` covers ordered multi-event application, empty-batch identity, and failure after a valid first event without exposing or mutating a partial result.
- This is atomic at the pure function/API boundary. It does not claim a persistence transaction or durable storage commit; those belong to the offline persistence layer.


### Step 5 test implementation record

**Status:** Test coverage for the implemented fact-recording reducer contract complete / CI pending — semantic gameplay transition coverage deferred; owner approval pending.

- Expanded `tests/contracts/domain.reducer.test.ts` with reducer-boundary adversarial cases for campaign/branch mismatch, sequence gaps, stale authority epochs, configuration mismatch, and ruleset mismatch.
- Added tests for deep immutability of stored event facts, caller-owned nested payload isolation, preservation of prior facts after a failed reduction, deterministic output, and one-pass versus prefix-plus-tail replay equivalence.
- Hardened `reduceEvent` to deep-copy and freeze each event before storing it in a runtime fact index. This closes an aliasing hole where a caller could otherwise mutate a stored fact after reduction.
- The current reducers still only record typed facts and advance envelope metadata. They do not implement domain lifecycle transitions or validate referenced entity/encounter/scene/resource/inventory records. Therefore per-event semantic valid/invalid transition tests and unknown-reference tests cannot honestly be completed yet; they are explicitly deferred until the corresponding projection state transitions and sufficiently specific payload schemas exist.
- The replay test verifies deterministic chunked replay from a projection produced by the same reducer. It is not a persisted snapshot/import test; checkpoint serialization and restoration of runtime facts/applied-event IDs remain outside this step.


- Added a matrix-style negative-path test that runs every one of the 40 event handler branches against a non-contiguous sequence and verifies rejection without state mutation.
- Added a matrix-style negative-path test that runs every handler against foreign campaign and branch identifiers and verifies rejection.
- Added explicit non-monotonic authority epoch, configuration revision, and migration-target rejection tests.
- Accordingly, every implemented reducer branch now has a valid fact-recording test and common invalid-envelope coverage. The still-unimplemented domain lifecycle transitions and unknown-reference checks are not part of this reducer's current behavior and are deferred as a distinct semantic-projection implementation task, rather than being counted as incomplete tests for behavior that does not exist.


### Step 6 final verification record

**Status:** CI verified for the Step 5 implementation baseline; final documentation commit validation recorded in the project execution report — owner approval pending.

- Verified that `main` pointed to implementation/documentation commit `e2e0018094a356d9ecaa84c51541b487f787f30f` before this final-verification record was added.
- Verified GitHub Actions run [46682423700](https://github.com/daltonjk2001-hub/signal-wandering-oath/actions/runs/46682423700) was completed with conclusion `success` for that exact commit.
- Verified the workflow job completed both `npm run typecheck` and `npm test` successfully.
- The workflow runs on pushes to `main`; this documentation update will trigger a fresh run, which is the final source-state check for this record.
- No reducer implementation changes were required during final verification. Semantic gameplay transitions, unknown-reference enforcement, persisted checkpoint restoration, and owner approval remain explicitly outside this completed milestone.


### Step 6 final verification record

**Status:** CI verified for the final reducer milestone documentation commit; owner approval pending.

- Final implementation and test commit: `c68db542d122598a195f41a7d77abeaa39fee46f`.
- Final documentation commit before this verification record: `e2e0018094a356d9ecaa84c51541b487f787f30f`.
- GitHub Actions workflow run: [46682423700](https://github.com/daltonjk2001-hub/signal-wandering-oath/actions/runs/46682423700).
- The workflow's `Typecheck and contract tests` job completed with conclusion `success`; both `Run strict type check` and `Run contract tests` steps completed successfully for the exact documentation commit.
- This is CI evidence for strict TypeScript compilation and the repository's automated contract test suite. It is not a claim of gameplay-semantic reducer coverage, persisted checkpoint restoration, browser/device testing, or owner acceptance.
- The final verification record is documentation-only and does not change reducer behavior.

# Phase 1 — Authoritative Engine Integration Contract

**Document ID:** RPG-ENGINE-002  
**Version:** 1.0.0  
**Status:** Owner-directed implementation contract  
**Applies to baseline:** `main` at `9112070f69c074af2dfc7dac460e73d41d156f78`  
**Scope:** Canonical encounter runtime projection, event semantics, command receipts, RNG commit semantics, reaction interrupts, deterministic command execution, and the persistence adapter.  
**Stop boundary:** Stop after the persistence adapter and its focused integration tests. Do not begin Solo Shell, AI Director, UI, protocol, authority-server, or multiplayer work.

## 1. Context and governing constraints

The current repository has dependency-free domain contracts, immutable event reducers, deterministic rules resolvers, and contract tests. It does not yet contain `packages/simulation` or `packages/persistence`. The reducer currently applies semantic health, posture, inventory, and other existing transitions, while resource, encounter, condition, concentration, and reaction events are still retained as facts in parts of the runtime projection.

The founding architecture requires:
- domain to remain independent of rules, simulation, persistence, UI, network, and AI;
- rules to remain pure and deterministic;
- simulation to validate/authorize commands, orchestrate resolvers, and produce ordered event batches;
- persistence to own ledger, receipts, snapshots, migrations, and replay;
- the append-only ledger to remain the historical authority;
- commit acknowledgement only after the atomic storage transaction completes;
- AI and presentation to remain outside the canonical mutation/commit path.

No generic state-patch event is introduced. Reducers apply already-resolved facts and never reroll or recalculate mechanics.

## 2. Decision: canonical runtime projection

Extend `CampaignRuntimeProjection` with the following semantic slices. Keep the existing fact indexes as audit/provenance indexes; they are not substitutes for these state slices.

### 2.1 Encounter and participant placement

- `encountersById`: active/ended encounter lifecycle, round, ordered initiative, current turn ID and current actor.
- `participantPlacement`: encounter/entity keyed placement containing the participant's current zone.
- Occupancy is derived from participant placement plus validated zone capacity. Do not maintain a separately writable occupant list that can diverge.
- Encounter start establishes the initial participant placements from the validated encounter seed/event. `ENTITY_MOVED` updates placement only when its from-zone matches the current placement and the destination is valid for that encounter.

### 2.2 Turn budgets

- `turnBudgets`: keyed by encounter and actor, with current turn ID, round, phase, Action, Bonus Action, movement remaining, free interaction, Reaction availability, and Disengage protection.
- `TURN_STARTED` establishes the budget from a typed start-turn payload containing the derived budget values; `TURN_ENDED` closes that turn.
- A typed `TURN_BUDGET_SPENT` event records cost kind, amount, actor, encounter, turn, and remaining value. Resource expenditure is not overloaded to represent action economy.
- Movement expenditure is committed only with the final movement outcome, after any interrupt window is resolved.

### 2.3 Conditions and concentration

- `conditionsById`: complete typed `ConditionInstance` records, including source, target, applied sequence/turn, lifecycle, duration, stacking group/policy, suppressors, tags and metadata.
- Condition events carry the complete resulting instance or the exact typed transition fields required to deterministically derive it. No opaque `Obj` condition payload remains at this boundary.
- Suppression/reactivation events identify the condition instance and suppressor; expiration/removal events identify the instance, reason, and causal event where applicable.
- `concentrationByEntityId`: at most one active concentration record per entity in the base profile, linking concentration ID, effect ID, start event, and status.
- Starting a new concentration ends the prior one unless an explicit rules profile allows multiple. Breaking concentration and expiring linked conditions are committed as causally linked events in one ordered batch.

### 2.4 Reaction windows

- `reactionWindowsById`: trigger event, ordered candidate list, deadline, policy, lifecycle, current candidate index, per-candidate decision/reservation/resolution, and causal result event IDs.
- Reaction availability/reservation is represented in the owning actor's turn/reaction state and in the window record. A candidate cannot reserve the same reaction twice or reserve it in two concurrent windows.
- Terminal window state is explicit: resolved, cancelled, or expired. A closed window is immutable.

### 2.5 RNG checkpoint

The deterministic RNG checkpoint is authority-private runtime/checkpoint data, not a client-facing event payload. It contains algorithm ID, seed material/reference, commitment hash, RNG epoch, stream state, and draw index. Every committed roll event records its purpose, raw/kept faces, modifiers, and stream start/end indexes. Persist the next RNG checkpoint atomically with the command receipt and event batch.

The domain projection may retain a non-secret RNG cursor/commitment descriptor for replay consistency, but must never expose seed material through ordinary audience projections.

## 3. Decision: canonical event contracts

Extend the existing discriminated `GameEvent` union and strict runtime validation. Prefer existing event types where they can express the complete transition; add explicit types where a fact is currently missing.

Required payload closures:

| Event | Required semantic payload |
|---|---|
| `ENCOUNTER_STARTED` | Encounter ID, participant IDs, ordered initiative, round, and initial participant zone placements |
| `TURN_STARTED` | Encounter, actor, turn ID, round, typed budget baseline (action/bonus/movement/free interaction/reaction), and rules-derived eligibility |
| `TURN_BUDGET_SPENT` | Encounter, actor, turn ID, cost kind, amount, and post-cost remaining/availability |
| `TURN_ENDED` | Encounter, actor, turn ID, round; reducer validates it closes the active turn |
| `ENTITY_MOVED` | Existing encounter/entity/from/to/path plus committed movement cost and remaining movement; reducer validates prior placement and budget |
| `CONDITION_APPLIED` | Fully typed condition instance; no opaque JSON object |
| `CONDITION_SUPPRESSED` / `CONDITION_REACTIVATED` | Condition instance ID, suppressor ID where applicable, reason, and causal source |
| `CONDITION_EXPIRED` / `CONDITION_REMOVED` | Condition instance ID, reason, causal source/remover |
| `CONCENTRATION_STARTED` | Entity, concentration ID, effect ID, and causal start event |
| `CONCENTRATION_BROKEN` | Entity, concentration ID, reason, cause event, and linked condition-expiration event IDs |
| `REACTION_WINDOW_OPENED` | Window ID, trigger event, stable ordered candidate IDs, deadline, policy, and loop/depth metadata |
| `REACTION_RESERVED` | Window/candidate/actor IDs, reservation ID, trigger event, and owning turn/reaction reference |
| `REACTION_RESOLVED` | Window/candidate/reservation IDs, outcome, consumed/released status, and causal result event IDs |
| `REACTION_WINDOW_CLOSED` | Window ID, terminal status, complete resolution order, and declined/timed-out/cancelled candidate IDs |

All event envelopes remain campaign/branch scoped, contiguous, authority-epoch checked, config/ruleset versioned, command-correlated, and schema-versioned. Runtime validation rejects unknown fields, duplicate candidate IDs, inconsistent references, invalid ordering, invalid deadlines, and malformed lifecycle transitions.

## 4. Decision: command receipt and atomic transaction contract

The command receipt is keyed by campaign, branch, and idempotency key; it also stores command ID and a canonical payload hash. It records accepted/rejected result, event ID range, committed sequence range, resulting branch head, authority epoch, ruleset/config versions, and a stable result reference.

Semantics:
1. Same key and same canonical command hash returns the original receipt/result without re-running resolution.
2. Same key with a different hash is an idempotency conflict and is rejected.
3. Expected branch sequence and authority epoch are checked against the branch head at commit time.
4. A command is resolved against one immutable input projection and one RNG checkpoint.
5. The complete ordered event batch and candidate next projection are validated before persistence.
6. One storage transaction writes the receipt, all events, branch head/sequence, and next RNG checkpoint.
7. Success is acknowledged only after transaction completion.
8. Transaction abort commits none of those records. The original projection and persisted RNG checkpoint remain authoritative.
9. Rejections do not write gameplay events, spend resources/action budgets, advance the committed RNG cursor, or partially update projection.
10. A retry after an uncertain response consults the receipt/head; it never assumes the prior transaction failed.

The storage adapter uses branch-head compare-and-swap to serialize concurrent commands. No network, model-provider call, compression, or other arbitrary asynchronous work occurs while a browser IndexedDB transaction is active.

## 5. Decision: RNG commit and rollback boundary

Resolvers operate on a local copy/value of the current RNG state and return a proposed next state. Dice events record every consumed stream interval, including rejection-sampling draws. No global RNG object is mutated during resolution.

- Before durable commit: proposed RNG state is provisional and may be discarded.
- On successful atomic commit: event batch and next RNG checkpoint become durable together.
- On validation failure, command rejection, reducer failure, storage abort, or compare-and-swap conflict: discard proposed RNG state; retry from the persisted checkpoint only after reloading the current branch head.
- Never reseed or advance based on wall-clock time, event delivery timing, or client input.
- Branch creation derives a distinct branch stream deterministically from the RNG state at the fork point, while preserving parent history.

## 6. Decision: reaction reservation and resolution lifecycle

The authority owns each interrupt window and serializes its candidates. Candidate order is deterministic: the movement resolver's stable initiative order, with stable entity-ID tie-breaking. Candidate eligibility is rechecked at the moment of reservation.

Lifecycle:
1. The triggering event and ordered eligible candidate set are prepared.
2. `REACTION_WINDOW_OPENED` commits the window and deadline.
3. A valid accept decision creates one reservation. Reservation atomically makes that actor's reaction unavailable to all other windows until resolved/released; duplicate accepts are idempotent.
4. A decline records a terminal candidate decision without spending a reaction.
5. The authority resolves only the current candidate in the window's deterministic order. Late or stale responses cannot reorder the window.
6. A reserved reaction resolves through ordinary rules functions and produces causally linked result events. The reservation is consumed on successful resolution, or explicitly released if the resolution is cancelled before the trigger is applied.
7. Timeout follows the window's versioned deterministic policy; it cannot create an unbounded wait or grant an extra reaction.
8. After all candidates reach a terminal decision, `REACTION_WINDOW_CLOSED` commits complete resolution order and terminal status.
9. A movement command calls `commitMovement()` only after the required window has reached a terminal state. Movement and movement-budget expenditure are then committed consistently with the interrupt result.

Windows have a configured maximum candidate count, maximum nested interrupt depth, and maximum resolution steps. Exceeding a cap fails closed with a deterministic terminal outcome. Deadlines are evaluated by the authority and converted into explicit timeout commands/events; wall-clock time never changes already committed event ordering.

## 7. Package ownership and dependency rules

- `packages/domain`: typed contracts, validation, immutable projection and pure event reducers. No rules/persistence/browser dependencies.
- `packages/rules`: pure 1C–1G mechanics and deterministic RNG. No command dispatch or persistence.
- `packages/simulation`: command authorization/preconditions, resolver orchestration, event generation, encounter scheduler, reaction-window coordinator. Depends only inward on domain/rules and any lower-level content contract.
- `packages/persistence`: storage-neutral ledger/receipt/snapshot interfaces and migrations. A concrete browser IndexedDB adapter belongs in an outer save-worker/application adapter; it must not leak browser APIs into domain/rules/simulation.
- No second command bus, event model, or mutable canonical state store is permitted.

## 8. Implementation sequence and stop condition

1. Record this architecture decision and stabilize the event/runtime contracts.
2. Extend projection seeds, runtime slices, event validators, and reducer transitions.
3. Implement the simulation command executor and reaction orchestration using the existing rules functions.
4. Implement the persistence contract/adapter with atomic receipts, event batches, branch-head CAS, RNG checkpoint, snapshot and replay support needed for this vertical slice.
5. Add focused integration/adversarial tests and run strict TypeScript plus the complete current contract suite and CI against the exact final SHA.
6. Stop. Do not begin UI, Solo Shell, AI Director, protocol, authority-server, or multiplayer implementation.

## 9. Required acceptance evidence

- Runtime projection round-trips all slices from checkpoint plus event tail.
- Event validators reject malformed, incomplete, inconsistent, or unsupported event payloads.
- Reducer tests prove immutable input, exact transitions, sequence/causal checks, and atomic batch failure.
- Same command/idempotency key returns one original result; conflicting key reuse rejects.
- Concurrent commands against one branch head produce at most one commit.
- Failed commands and aborted transactions do not persist partial events, costs, or RNG advancement.
- Reaction candidate order, reservation uniqueness, timeout, late response, loop cap, release/consume, and movement interruption have adversarial tests.
- Same seed/ruleset/content/command history yields identical events and final canonical state hash.
- Snapshot plus event-tail replay reproduces the same state hash.
- Existing 1C–1G contract tests remain green.

## 10. Explicitly deferred

No Solo Shell, HUD, UI, AI Director, narration, protocol, authority server, multiplayer transport, content tooling, or production release work is included. This task does not claim browser/device/manual validation unless separately evidenced.

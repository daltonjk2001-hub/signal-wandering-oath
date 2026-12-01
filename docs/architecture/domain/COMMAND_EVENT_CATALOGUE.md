# Phase 0 — Command and Event Catalogue

**Document ID:** RPG-COMMAND-EVENT-001  
**Version:** 0.6.0  
**Status:** Initial closed contracts implemented — Phase 1 semantic HP, zero-HP, and nonlethal knockout contracts implemented and CI-verified  
**Scope:** Canonical command intents, event facts, command outcomes, ordering, and transaction rules. This document does not implement rules resolution or runtime schemas.

## 1. Purpose and authority

This catalogue defines the closed set of state-changing requests accepted by the domain boundary and the immutable facts the deterministic engine may commit.

- A command is an authorized request, not proof that an action occurred.
- A domain event is a committed fact, not a request or suggestion.
- The deterministic rules engine is the sole authority for validation, dice, calculations, and canonical mechanical state transitions.
- AI output is a proposal only. It must be validated, permission-checked, and translated into an ordinary command with an accountable issuer.
- UI projections, narration, previews, and optimistic client state are not canonical.
- No generic patch/update command or event is permitted.

The catalogue is aligned to the project's 2024 revised fifth-edition compatibility target, but individual rules resolution is delegated to the rules package and applicable licensed content.

## 2. Common envelope and processing contract

Every command uses the existing `CommandEnvelope` contract:

- `id`, `campaignId`, `branchId`
- closed `type` discriminant and type-specific payload
- issuer authority (`player | host | system`) and optional user/player/actor identity
- `expectedBranchSequence`, `authorityEpoch`
- `idempotencyKey`, `createdAt`, `schemaVersion`

The command envelope's generic `type: string` and `payload: JsonValue` are transport scaffolding only. The application boundary MUST narrow them to the closed `GameCommand` union below before execution.

### 2.1 Processing order

1. Parse and schema-validate the envelope and command payload.
2. Authenticate the issuer and authorize the command against campaign, actor, and session permissions.
3. Look up the idempotency key/command receipt. A duplicate returns the original outcome and MUST NOT execute again.
4. Verify campaign/branch identity, authority epoch, and expected branch sequence. A stale sequence is rejected; it is never silently rebased.
5. Validate current domain preconditions and resolve the command deterministically using the pinned rules/content/configuration and seeded RNG context.
6. If rejected, commit no mechanical mutation and spend no action, item, or resource.
7. If accepted, atomically append the complete ordered event batch, update the projection/snapshot metadata, and persist the command receipt.
8. Acknowledge durable success only after the storage transaction completes.
9. Generate narration and presentation updates asynchronously from committed facts. AI latency MUST NOT hold the rules lock.

A command may emit zero or more domain events. A successful no-op must be explicitly defined by its command contract; otherwise reject it.

### 2.2 Command result (not a domain event)

The authority returns a command receipt:
- `accepted`: command ID, committed sequence range, event IDs, resulting branch head
- `rejected`: command ID, stable error code, safe explanation, current branch head, optional refresh hints

The founding spec includes `COMMAND_ACCEPTED` and `COMMAND_REJECTED` in its example event union. This catalogue treats acceptance/rejection as command-processing receipts rather than canonical world facts: they do not change game state and do not consume domain event sequence numbers. If operational audit later requires them in the ledger, they belong in a separate operational log, not the game-state event stream.

## 3. Command catalogue

All commands are scoped by the common envelope. Payloads below omit envelope fields. Names are stable discriminants; field types use the existing branded IDs where available. Any additional IDs (turn, reaction window, ability, item, resource, condition, content definition) require branded types before implementation.

### 3.1 Player and actor actions

| Command | Payload | Preconditions / effect boundary |
|---|---|---|
| `SUBMIT_ACTION` | `actorEntityId, intent` | General intent adapter for supported actions. Must resolve to a specific validated action; ambiguous intent is not submitted as a mechanical command. |
| `MOVE` | `actorEntityId, destinationZoneId, pathZoneIds[]` | Validate zone connectivity, movement allowance, movement mode, hazards, engagement, and interrupt opportunities against current state. Path is a requested route, not authority to teleport. |
| `ATTACK` | `actorEntityId, targetEntityId, abilityId, mode?` | Validate targetability, range, cover/line of effect, action economy, attack mode, and current target state; engine rolls and resolves. |
| `USE_ABILITY` | `actorEntityId, abilityId, targetEntityIds[], targetZoneIds[]?` | Validate ownership/availability, costs, targeting, limits, and effect definition. |
| `USE_ITEM` | `actorEntityId, itemId, targetEntityIds[], quantity?` | Validate inventory ownership, quantity, use restrictions, targets, and atomic consumption/effect. |
| `REACTION_CHOICE` | `actorEntityId, windowId, candidateId, choice: accept | decline` | Valid only for an open window and eligible candidate. Authority serializes resolution; timeout policy defaults to decline. |
| `END_TURN` | `actorEntityId, turnId` | Valid only for the current actor/turn. Resolve end-turn triggers and turn lifecycle in deterministic order. |
| `REST` | `actorEntityId, restType: short | long, durationMinutes` | Validate time, interruption, eligibility, and campaign rest rules; resolve recovery atomically. |
| `LEVEL_UP_CHOICE` | `actorEntityId, targetLevel, choiceId, selectedValue` | Validate progression eligibility and legal choice against the pinned character/content rules. |

### 3.2 Scene, encounter, and campaign lifecycle

| Command | Payload | Preconditions / effect boundary |
|---|---|---|
| `OPEN_SCENE` | `sceneId` | Scene belongs to active adventure/campaign and is eligible to open. |
| `CLOSE_SCENE` | `sceneId, outcome` | Scene is active; close or resolve its encounter context according to explicit rules. |
| `START_ENCOUNTER` | `encounterId, participants[]` | Participants and initial zone placements are valid; initialize encounter/initiative state through rules services. |
| `END_ENCOUNTER` | `encounterId, outcome` | Encounter is active and its resolution conditions are satisfied or explicitly abandoned. |
| `SET_PARTICIPANT_ZONE` | `encounterId, entityId, zoneId` | Administrative/system setup only unless a specific game rule authorizes it; not a substitute for tactical movement. |
| `CONFIGURE_CAMPAIGN` | `changes, effectiveAt: immediate | nextScene | nextEncounter` | Host/owner permission required. Mechanical dials are campaign-wide; effective timing is enforced and config revision increments. |
| `UPDATE_PLAYER_EXPERIENCE` | `playerId, preferences` | Presentation, pacing, and disclosure preferences only; MUST NOT alter shared mechanical outcomes. |

### 3.3 Session, authority, and history

| Command | Payload | Preconditions / effect boundary |
|---|---|---|
| `JOIN_SESSION` | `playerId, inviteCredential` | Authenticate and authorize membership; credential is secret input and MUST NOT be copied into canonical domain events. |
| `LEAVE_SESSION` | `playerId` | Remove or suspend session participation; does not delete character or campaign history. |
| `CREATE_BRANCH` | `sourceBranchId, sourceSequence, name` | Source sequence must exist. Create a new branch rooted at immutable historical state; never rewrite source history. |
| `SWITCH_BRANCH` | `branchId` | Session-level selection only; verify access and branch ancestry. It does not mutate historical events. |

### 3.4 System-originated commands

System commands use issuer authority `system` and must identify the responsible subsystem in authorization/audit metadata.

| Command | Payload | Preconditions / effect boundary |
|---|---|---|
| `RESOLVE_REACTION_TIMEOUT` | `windowId, timedOutCandidateIds[]` | Authority timer only; apply configured timeout choice and stable ordering. |
| `ADVANCE_ENCOUNTER_SCHEDULER` | `encounterId, schedulerToken` | Internal scheduler transition only; must be deterministic and idempotent. |
| `APPLY_CONTENT_MIGRATION` | `migrationId, fromVersion, toVersion` | Explicit approved migration; validates source/target versions and emits specific migration facts. Never invent missing inventory/resources. |

System commands are not client-submittable. The system command list may be extended only with a named purpose, authorization rule, and corresponding event semantics.

## 4. Event catalogue

Events are a closed discriminated union. Each event uses the common envelope in `event.ts`: event/campaign/branch IDs, branch sequence, authority epoch, optional originating command ID, optional actor player ID, causal event IDs, config revision, ruleset version, commit timestamp, and schema version.

Event payloads describe facts after resolution. Events MUST be sufficient to deterministically rebuild canonical state without asking AI or consulting mutable external services.

### 4.1 Command and random resolution

| Event | Payload (conceptual) | Meaning |
|---|---|---|
| `DICE_ROLLED` | `rollId, purpose, formula, seedReference, faces[], modifiers[], total` | Records authoritative random result and explainable inputs. Do not expose secret seed material to unauthorized projections. |
| `CHECK_RESOLVED` | `actorEntityId, ability, skillId?, dc, total, margin, outcome, rollId` | Records resolved ability/skill check and degree/outcome. |
| `CONTEST_RESOLVED` | `initiatorId, defenderId, totals, winnerId, rollIds[]` | Records opposed check result; tie policy follows current rules contract. |
| `ATTACK_RESOLVED` | `attackerId, targetId, abilityId, attackType, hit, critical, attackTotal, targetAC, rollId` | Records attack result before downstream damage application. |
| `COMMAND_REJECTED` | Not a domain event in this catalogue | Rejection is represented by a command receipt; no canonical state event is emitted. |

### 4.2 Health, damage, and resources

| Event | Payload (conceptual) | Meaning |
|---|---|---|
| `DAMAGE_APPLIED` | `sourceId, targetId, packets[], totalAfterMitigation, hpLost, tempHpLost, critical, zeroHpOutcome?, zeroHpReason?, attackEventId?` | Records resolved damage packets and actual HP/temp HP losses. |
| `HEALING_APPLIED` | `sourceId, targetId, requestedAmount, hpGained` | Records actual healing/resource change, not merely the requested amount. |
| `ENTITY_DEFEATED` | `entityId, causeEventId, defeatedState` | Records entry into the rules-defined defeated/death state. |
| `ENTITY_STABILIZED` | `entityId, sourceId, method, resolutionEventId` | Records stabilization when applicable under the rules profile. |
| `ENTITY_FIRST_AID_APPLIED` | `entityId, sourceId, resolutionEventId` | Records early recovery from nonlethal knockout after a successful DC 10 Wisdom check. |
| `ENTITY_FIRST_AID_APPLIED` | `entityId, sourceId, resolutionEventId` | Records early recovery from nonlethal knockout after a successful DC 10 Wisdom check. |
| `RESOURCE_SPENT` | `entityId, resourceId, amount, remaining` | Records a committed resource expenditure. |
| `RESOURCE_RESTORED` | `entityId, resourceId, amount, remaining, reason` | Records a committed resource restoration. |

### 4.3 Position, engagement, and encounter flow

| Event | Payload (conceptual) | Meaning |
|---|---|---|
| `ENTITY_MOVED` | `encounterId, entityId, fromZoneId, toZoneId, traversedZoneIds[]` | Records validated movement. Forced movement and teleport semantics are explicit in the resolution facts/rules metadata. |
| `ENGAGEMENT_STARTED` | `engagementId, encounterId, entityA, entityB, reason` | Records creation of an engagement relationship. |
| `ENGAGEMENT_ENDED` | `engagementId, encounterId, reason` | Records termination; never silently delete relationship history. |
| `ENCOUNTER_STARTED` | `encounterId, participantIds[], initiativeOrder[], round` | Records initialized encounter state. |
| `TURN_STARTED` | `encounterId, actorId, turnId, round` | Records turn start and scheduler position. |
| `TURN_ENDED` | `encounterId, actorId, turnId, round` | Records turn end after end-turn triggers. |
| `ENCOUNTER_ENDED` | `encounterId, outcome` | Records encounter completion/abandonment. |

### 4.4 Conditions and concentration

| Event | Payload (conceptual) | Meaning |
|---|---|---|
| `CONDITION_APPLIED` | `conditionInstance` | Records a new condition instance with source, duration, stacking, and lifecycle data. |
| `CONDITION_SUPPRESSED` | `conditionId, suppressorId, reason` | Condition remains present but its effects are suppressed. |
| `CONDITION_REACTIVATED` | `conditionId, reason` | Suppression ended and condition duration remains. |
| `CONDITION_EXPIRED` | `conditionId, reason` | Condition duration/lifecycle ended. |
| `CONDITION_REMOVED` | `conditionId, removerId, reason` | Condition explicitly removed before natural expiry. |
| `CONCENTRATION_STARTED` | `entityId, concentrationId, effectId` | Records start of a concentration-bound effect. |
| `CONCENTRATION_BROKEN` | `entityId, concentrationId, reason, causeEventId?` | Records end of concentration and linked effects as resolved by rules. |

### 4.5 Inventory, rests, progression, and campaign configuration

| Event | Payload (conceptual) | Meaning |
|---|---|---|
| `ITEM_GRANTED` | `entityId, itemId, quantity, sourceId` | Records inventory acquisition. |
| `ITEM_CONSUMED` | `entityId, itemId, quantity, reason` | Records actual item consumption. |
| `ITEM_TRANSFERRED` | `fromEntityId, toEntityId, itemId, quantity` | Records ownership transfer. |
| `REST_COMPLETED` | `entityId, restType, elapsedMinutes, recoveredResourceIds[], startEventId?` | Records a completed rest and actual recovery. |
| `LEVEL_UP_APPLIED` | `entityId, fromLevel, toLevel, selectedChoices[]` | Records validated progression choice application. |
| `CAMPAIGN_CONFIG_CHANGED` | `previousRevision, configRevision, changes, effectiveAt` | Records campaign-wide mechanical dial change. |
| `PLAYER_EXPERIENCE_UPDATED` | `playerId, preferences` | Records player-scoped presentation settings, not canonical mechanical rules. |

### 4.6 Scene, branch, session, and migration

| Event | Payload (conceptual) | Meaning |
|---|---|---|
| `SCENE_OPENED` | `sceneId` | Records scene activation. |
| `SCENE_CLOSED` | `sceneId, outcome` | Records scene closure. |
| `BRANCH_CREATED` | `branchId, sourceBranchId, sourceSequence` | Records a new history branch rooted at an existing committed sequence. |
| `SESSION_MEMBER_JOINED` | `playerId, membershipRole` | Records authorized campaign/session membership if membership is part of canonical campaign state. |
| `SESSION_MEMBER_LEFT` | `playerId, reason` | Records membership departure without deleting campaign records. |
| `CONTENT_MIGRATION_APPLIED` | `migrationId, fromVersion, toVersion, affectedRecordIds[]` | Records explicit schema/content migration. |
| `AUTHORITY_EPOCH_CHANGED` | `previousEpoch, newEpoch, checkpointSequence, newAuthorityId` | Records authority fencing transition when authority ownership is canonicalized. |

## 5. Reaction and interrupt event sequence

Reaction windows are serialized by the authority. A normal interrupt lifecycle is:

1. A triggering action resolves to a trigger fact (for example, movement leaving an engagement).
2. `REACTION_WINDOW_OPENED` records the window ID, trigger event ID, eligible candidate IDs, deadline, and resolution policy.
3. `REACTION_CHOICE` commands are accepted only from eligible candidates while the window is open.
4. The authority orders choices deterministically and resolves each reaction through ordinary rules commands/events.
5. `REACTION_WINDOW_CLOSED` records final resolution order, declined candidates, and timed-out candidates.

The reaction window is a rules/simulation state machine. The catalogue does not define every trigger, candidate-selection formula, or timeout duration. Default timeout choice is decline. Movement interrupted by an opportunity attack is canceled if the mover can no longer continue. Forced movement and teleport do not provoke by default unless a rule explicitly says otherwise.

## 6. Ordering, atomicity, and causality

- Events in one committed batch have contiguous, monotonically increasing branch sequence numbers.
- Event order is semantically meaningful: for example, attack resolution precedes damage application; damage precedes concentration checks/breaks where applicable; movement-triggered reactions resolve before movement completion when the rules require interruption.
- All events caused by one command are committed atomically. No partial resource spend or partial event batch is allowed.
- A rejected command emits no canonical domain events and has no mechanical side effects.
- A command-caused event references its command ID. Explicit system-originated events may omit it but must retain causal references and system authority audit context.
- Causation is represented with `causedByEventIds`; event order is represented by branch sequence. Do not infer causality solely from adjacent sequence numbers.
- Reducers are pure, deterministic, and exhaustive over the event union. Unknown event types fail closed; no generic patch reducer exists.
- Event payloads record resolved values needed for replay/explanation (actual HP lost, actual resource remaining, final target/roll outcomes), not only requested values.
- Dice outcomes and all mechanical calculations are produced by the deterministic engine. AI narration may quote committed outcomes but cannot create them.

## 7. Explicit rejection codes

The following stable codes are the initial minimum set. Error text is presentation and may evolve; codes are contract values.

| Code | Meaning |
|---|---|
| `INVALID_ENVELOPE` | Envelope or payload failed schema validation. |
| `UNAUTHENTICATED` | Issuer could not be authenticated. |
| `FORBIDDEN` | Issuer lacks permission for this command/actor/campaign. |
| `UNKNOWN_COMMAND` | Discriminant is not in the supported command union. |
| `UNKNOWN_REFERENCE` | Referenced entity/content/zone/scene/etc. does not exist in scope. |
| `STALE_SEQUENCE` | Expected branch sequence does not match current head. |
| `STALE_AUTHORITY_EPOCH` | Command was issued under an obsolete authority epoch. |
| `IDEMPOTENCY_CONFLICT` | Same idempotency key was reused with a different command body. |
| `INVALID_STATE` | Command preconditions are not met in current state. |
| `OUT_OF_RANGE` | Target is not legally reachable/targetable under current rules. |
| `INSUFFICIENT_ACTION` | Required action economy is unavailable. |
| `INSUFFICIENT_RESOURCE` | Required resource/item quantity is unavailable. |
| `INVALID_TARGET` | Target selection is missing, ambiguous, or illegal. |
| `REACTION_WINDOW_CLOSED` | Reaction choice is late or window is no longer open. |
| `CONTENT_VERSION_MISMATCH` | Required content/rules version is unavailable or mismatched. |
| `BRANCH_NOT_FOUND` | Branch or requested fork sequence does not exist. |
| `MIGRATION_REQUIRED` | State must be migrated before this command can execute. |

A retryable transport/storage failure is not a domain rejection and must not be reported as a committed command outcome.

## 8. Catalogue exclusions and deferred detail

This catalogue intentionally does not define:
- Complete action-intent grammar or natural-language parsing.
- All spell, feature, item, class, monster, and condition-specific command variants.
- Full character-sheet/stat-block event payloads.
- Damage-type catalogue and mitigation algorithms, healing/death-save, concentration, rest, progression, and condition algorithms.
- Full initiative, movement cost, range-band, cover, line-of-effect, AoE, and opportunity-attack calculations.
- Full reaction trigger registry and simultaneous-choice policy.
- Authentication protocol, invite credential storage, multiplayer membership authority, and authority lease implementation.
- Detailed nested schemas for content-specific payloads, reducer implementations, persistence DTOs, and migrations.
- Branch merge (branch creation/forking is supported; merge is not implied).

These are follow-on contracts or rules-engine work; they must not be silently inferred from this catalogue.

## 9. Acceptance criteria

- [x] Command categories and initial closed discriminants are named.
- [x] Event categories and initial closed discriminants are named.
- [x] Commands and events are separated from AI proposals, receipts, and projections.
- [x] Sequence, authority epoch, idempotency, branch, and atomicity behavior is specified.
- [x] Reactions have an explicit serialized lifecycle boundary.
- [x] Generic patch commands/events are prohibited.
- [ ] Owner approves command/event names and payload contracts.
- [x] TypeScript discriminated unions and per-variant runtime payload schemas are implemented.
- [x] Every initial command/event variant has a valid-payload fixture plus missing-field and unknown-field rejection tests.
- [x] Strict TypeScript check and configured contract test workflow pass on corrected implementation commit.
- [ ] Exhaustive reducers and golden replay tests pass.

**Current status:** The initial 23 command variants and 40 event variants now have closed TypeScript discriminants and fail-closed runtime payload parsers. Per-variant runtime parsers and adversarial fixture coverage are implemented and verified by GitHub Actions run [#28](https://github.com/daltonjk2001-hub/signal-wandering-oath/actions/runs/46595508884) on corrected implementation commit `1fdf28a65b53cd572ca867d01a44fe6847972d95` (strict typecheck and contract tests both passed). The original commit `48c3f38` failed because of literal escaped newline sequences; those were corrected in the verified descendant commit. Owner approval remains open. Reducers and golden replay tests remain deferred.

## 10. Initial TypeScript contract implementation

The initial catalogue is represented by `GameCommand` / `CommandPayloads` and `GameEvent` / `EventPayloads` in the domain package. The exported discriminant registries contain 23 commands and 40 events. `parseGameCommand` and `parseGameEvent` first validate the common envelope, then reject unknown discriminants, unexpected payload keys, missing required fields, invalid primitive/array shapes, and the catalogue's explicitly constrained enum and monotonicity cases. Optional payload fields are allow-listed per discriminant; a field optional on one variant is not accepted on another. The closed-contract test suite contains fixtures for all 23 command and 40 event variants and checks valid payload acceptance plus missing/unknown field rejection. A CI-discovered source-formatting defect (literal escaped newline sequences) was corrected in the command, event, and runtime-validation modules; the corrected implementation passed the full TypeScript contract workflow.

The payload types intentionally use opaque JSON for catalogue fields whose detailed rules/content schema is deferred (for example action intent, condition instances, and configuration maps). For the initial Phase 1 combat slice, damage packets are now typed as { damageType, amountAfterMitigation }; packet amounts must sum to totalAfterMitigation. HEALING_APPLIED records requested healing and actual HP gained only; temporary HP changes are not represented by that event. This closes the outer operation vocabulary and payload field shape; it does not claim to define all game-specific nested data semantics. Invite credentials are accepted only as command input and are not represented in any event payload.

The event catalogue's reaction-window lifecycle is represented by `REACTION_WINDOW_OPENED` and `REACTION_WINDOW_CLOSED`. Command receipts remain outside the canonical event union. The broad legacy `CommandEnvelope` and `DomainEvent` interfaces remain transport-compatible scaffolds; trust boundaries must call the closed parsers to obtain `GameCommand` / `GameEvent`.


## 11. Phase 1 combat payload refinement

The Phase 1 health slice replaces the earlier opaque damage packet payload with typed packet entries (`damageType`, `amountAfterMitigation`). Runtime validation enforces non-negative safe-integer packet values, packet-total agreement, and bounded actual healing. `HEALING_APPLIED` no longer carries the ambiguous `tempHpChanged` field. These contracts and the semantic health reducer passed the strict TypeScript and contract-test workflow on commit `0ebe3972900db5c0ab0e7c44fe4e4da02cc4006b` (run #46692768048).


## 12. Zero-HP lifecycle event contract refinement

The Phase 1 combat event union now includes `DEATH_SAVE_RESOLVED` (`entityId`, `rollEventId`, `d20`). `ENTITY_STABILIZED` now requires `resolutionEventId`; `CHECK_RESOLVED` may carry `targetEntityId` so the successful Wisdom check can be bound to the stabilized entity. `DAMAGE_APPLIED` now requires the committed `critical` flag and optionally carries `zeroHpOutcome` plus `zeroHpReason` together when it first reduces positive HP to 0. Runtime validation closes these new fields and validates d20 faces in the range 1–20. The semantic reducer verifies the corresponding state and causal references.


## 13. Verified Phase 1 lifecycle checkpoint

The typed damage, zero-HP outcome, death-save, stabilization event contracts and their reducer tests passed strict TypeScript checking and the full contract suite on commit `a0634c26f79188f551050e5324d91cc4f06ebcd0` (GitHub Actions run #46694800344).


## 14. Nonlethal knockout event contract

The event union now records `ATTACK_RESOLVED.attackType` (`melee` or `ranged`) so a nonlethal knockout cannot be authorized by narration or a ranged attack. `DAMAGE_APPLIED` may reference the committed melee hit through `attackEventId` when its explicit outcome is `knocked-out`. `ENTITY_FIRST_AID_APPLIED` records early recovery from a committed successful DC 10 Wisdom check. `REST_COMPLETED.startEventId` optionally binds a completed Short Rest to the knockout event; the reducer requires this causal link when the target is knocked out.


## 15. Verified nonlethal knockout checkpoint

The nonlethal attack, damage, first-aid, and Short Rest event contracts passed strict TypeScript checking and all contract tests on commit `bfa66081e78a648f36e13e385b4a19fc4e7dcbbd` (GitHub Actions run #46696243833).

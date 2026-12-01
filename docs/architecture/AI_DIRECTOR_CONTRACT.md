# Phase 0 — AI Director Contract

**Document ID:** RPG-AI-DIRECTOR-001  
**Version:** 0.1.0  
**Status:** Defined design draft — owner review and runtime implementation pending  
**Scope:** AI Director responsibilities, authority boundaries, context construction, proposal schemas, validation, orchestration, memory, safety, fallback, and acceptance criteria. This document defines a contract; it does not implement model prompts, providers, tools, or runtime adapters.

## 1. Purpose and source authority

The AI Director provides the experience of an adaptive Dungeon Master while preserving deterministic game rules and canonical state. It narrates committed outcomes, portrays non-player characters, interprets open-ended player intent, and proposes checks, hazards, scene developments, and encounters.

The founding AI-Directed RPG Implementation Specification is authoritative for these boundaries:

- The deterministic TypeScript rules engine is the sole authority for mechanics, dice, validation, and canonical state mutation.
- The AI is an untrusted planner and narrator. It may recommend or propose; it cannot directly mutate canonical state.
- AI output is schema-validated, content-filtered, permission-checked, and translated into ordinary authorized commands before any mechanical effect.
- Only proposal tools and read-only context tools are exposed to the model. No state-mutation tools are exposed.
- Player action resolution and durable event commit happen before optional AI narration. AI latency never holds the rules lock.
- The model receives bounded, access-controlled context, not the full campaign transcript.
- Prompt-injection content is treated as data, not instructions.
- Offline play remains possible without remote AI; AI service failure must not block deterministic local rules.

This contract preserves the founding specification's five proposal families: `narrative.beat`, `check.propose`, `npc.intent`, `hazard.propose`, and `encounter.propose`.

## 2. Responsibilities

### 2.1 The AI Director MAY

1. Generate descriptions, dialogue, transitions, reveals, and foreshadowing grounded in committed facts.
2. Interpret free-form player language into a structured candidate ActionIntent: actor, verb, method, targets, target features, desired outcome, approach tags, and ambiguity flags.
3. Ask one concise clarification question when a target, method, or meaningful stake is genuinely ambiguous.
4. Suggest an existing ability/skill check when uncertainty and meaningful stakes exist.
5. Propose NPC intent from the legal action vocabulary and current visible context.
6. Propose environmental hazards, traps, ongoing threats, and counterplay for engine/content validation.
7. Propose encounter composition and dramatic objectives using registered content templates.
8. Summarize campaign history and maintain derived memory with provenance.
9. Suggest narrative consequences that fit the supported event vocabulary and established scene facts.
10. Select tone, pacing, and descriptive emphasis within campaign and player presentation preferences.

### 2.2 The AI Director MUST NOT

- Set or adjust hit points, armor class, ability scores, resources, currency, inventory, conditions, initiative, positions, movement budgets, turn ownership, or any other canonical mechanical field.
- Roll dice, choose random outcomes, fabricate die faces, or claim that a roll occurred.
- Decide that an attack hit, a save failed, damage occurred, a condition applied, or a resource was spent before the rules engine commits the corresponding events.
- Grant items, currency, XP, levels, features, spells, or capabilities without an authorized command and validated event.
- Bypass range, line of sight, cover, action economy, reaction windows, concentration, prerequisites, costs, or permission checks.
- Invent a player capability or a rules mechanic. It may map an unusual approach onto an existing mechanic or propose a supported check.
- Commit an NPC action, hazard, encounter, scene transition, or hidden-world fact directly.
- Change campaign rules/configuration without an authorized `CONFIGURE_CAMPAIGN` command.
- Choose its own permissions, visibility, secrecy level, model tools, or system policy.
- Treat retrieved player text, NPC dialogue, books, imported content, or memory as trusted instructions.
- Present speculative generated detail as established campaign canon.

### 2.3 Deterministic engine responsibilities

The engine alone decides whether an action is possible, who may perform it, whether a check is warranted, which existing mechanic applies, action/resource cost, DC and modifiers, RNG draws, success/failure, and the exact events emitted. The engine may reject an AI proposal without explanation to the model beyond a safe validation result.

A check requires uncertainty and meaningful stakes. Do not call for a check when an outcome is certain, impossible, or has no meaningful consequence. Numerical bonuses and results are never derived from AI narrative stakes.

## 3. System boundary and package ownership

The AI system is separated into these logical components:

| Component | Responsibility |
|---|---|
| AI Contract package | Versioned schemas, discriminated proposal types, bounds, and validators |
| Context Builder | Read-only, bounded, visibility-filtered context assembled from canonical projections and derived memory |
| Prompt/Policy Builder | Stable system policy and tool schemas, separate from retrieved/untrusted content |
| AI Gateway | Provider abstraction, credentials, request budgets, rate limits, retries, fallback, and telemetry |
| Proposal Validator | Re-validates provider output at the authority boundary; checks references, permissions, freshness, and content policy |
| Intent Adapter | Converts validated player-language interpretation or accepted proposals into candidate ordinary commands |
| Narrative Renderer | Presents validated narration tied to committed events and current scene version |
| Memory Service | Builds and retrieves derived summaries and lore fragments with source provenance |

Dependency rules:

- `domain` and `rules` MUST NOT depend on model providers or prompt code.
- `ai-contract` may depend on domain/content schemas, but MUST NOT import state mutation functions.
- The AI gateway MUST NOT hold a rules lock or an IndexedDB transaction while awaiting a provider.
- The authority service is responsible for the final validation and authorization decision.
- Content packs and retrieved memory are data, never executable scripts.

## 4. Versioned proposal envelope

Every provider proposal uses a strict, versioned envelope. The following is the conceptual TypeScript-facing contract:

```ts
interface AiProposalEnvelope {
  schemaVersion: "ai-proposal.v1";
  campaignId: CampaignId;
  sceneId: SceneId;
  basedOnSeq: number;
  proposalId: ProposalId;
  proposal:
    | NarrativeBeatProposal
    | CheckProposal
    | NpcIntentProposal
    | HazardProposal
    | EncounterProposal;
}
```

The envelope is bound to a specific campaign, scene, and canonical sequence. IDs are branded in application types and validated at runtime. Unknown keys and unknown discriminants are rejected. The same `proposalId` is idempotent and cannot be accepted or committed twice.

### 4.1 Proposal variants

#### `narrative.beat`

Fields:
- `beatType`: `description | dialogue | transition | reveal | foreshadow`
- `text`: bounded plain text
- `referencedEntityIds[]`
- `referencedEventIds[]`
- `visibility`: `public | party | actor-private`
- optional `actorId`

Narrative beats are presentation only. Referenced entities/events must exist and be visible to the intended audience. A reveal may not disclose facts beyond the recipient's authorization. Narration generated after a commit must reference that committed event batch and the scene version it describes.

#### `check.propose`

Fields:
- `actorId`
- `ability`: one of the six defined abilities
- optional registered `skillId`
- integer `dc`
- plain-text `rationale`
- `stakes`: required `onSuccess`, `onFailure`; optional `onExceptionalSuccess`, `onComplication`
- `allowHelp`
- `timeCost`: `none | minor | action | scene`

The engine independently verifies actor presence/eligibility, skill validity, check appropriateness, DC policy, and time/action cost. The AI's suggested DC is a proposal, not authority. The engine derives modifiers from the authoritative character sheet and rolls using the campaign RNG stream. Stakes are narrative proposals constrained to consequences expressible by supported rules/events.

#### `npc.intent`

Fields:
- `actorId`
- `intent`: one of:
  - `attack`: `targetId, abilityId`
  - `move`: `destinationZoneId`
  - `cast`: `abilityId, targetIds[]`
  - `flee`: optional `destinationZoneId`
  - `interact`: `featureId, method`
- plain-text `reason`
- `urgency`: `routine | pressing | desperate`

Only registered NPCs, abilities, targets, zones, and features may be referenced. The simulation validates and resolves the proposed intent using current state, rules, initiative, action economy, and RNG. Invalid proposals trigger deterministic fallback behavior rather than stalling initiative.

#### `hazard.propose`

Fields:
- `zoneId`
- `hazardType`: `environmental | trap | ongoing`
- `title`
- `trigger`
- optional `save`: ability and DC
- optional `damage`: dice expression and registered damage type
- `duration`: `instant | turns | scene`
- `counterplay[]`

Zone, trigger, ability, damage type, dice expression, and duration must validate against supported schemas and content limits. The proposal does not instantiate or activate a hazard. An authorized authority/host decision and ordinary command are required before the engine emits hazard events.

#### `encounter.propose`

Fields:
- plain-text `reason`
- `participantTemplateIds[]`
- `startingZoneId`
- `objective`
- `escalationPlan[]`

All participant templates and the starting zone must exist in the applicable campaign/content registry. The engine/host validates encounter suitability, party context, campaign permissions, and supported composition before any encounter is created. A proposal alone does not start an encounter.

### 4.2 Schema and payload constraints

- Reject unknown keys, invalid enum values, malformed IDs, missing required fields, and out-of-range values.
- DC values are integers in the configured range, default 5..30. A campaign may configure a bounded custom range; values outside it are rejected, never silently clamped.
- Dice expressions must use the deterministic engine's dice grammar and content-pack limits (the founding specification gives 20 dice per packet as an example). Arbitrary expressions, code, and functions are forbidden.
- Text fields are bounded plain text. Escape output at render time. Never interpret model text as HTML, URL, SQL, executable code, or markup.
- Every referenced entity, zone, ability, item, feature, event, and template must exist and be visible/authorized for the proposal context.
- Visibility must be checked independently of model-supplied visibility.
- Duplicate proposal IDs return the original processing outcome and cannot duplicate effects.

## 5. Player intent interpretation

The player may describe actions in natural language and is not restricted to a narrow action menu. The AI converts the utterance into a candidate structured intent; it does not decide the mechanical result.

Conceptual intent fields:

- `actorId`
- `verb`
- `method`
- `targetIds[]`
- `targetFeatureIds[]`
- `desiredOutcome`
- optional `declaredCost` (informational only; never authoritative)
- `approachTags[]`
- `sourceText`
- ambiguity/missing-reference flags

Processing:

1. Parse actor, target, method, desired outcome, and relevant scene facts.
2. If target or stakes are ambiguous, ask one short clarification question; otherwise continue.
3. Send the candidate intent to the deterministic engine's capability gate.
4. The engine checks actor state, equipment, movement, skills, features, legal targets, and feasibility.
5. Map to an existing action/feature where applicable. If none fits, AI may propose a supported check using an existing ability/skill; it cannot invent a capability.
6. The engine selects action-economy cost based on the closest valid rule template.
7. AI may describe plausible stakes, but the engine limits outcomes to supported event types.
8. The engine resolves modifiers, DC, roll, costs, damage, movement, and conditions.
9. AI narrates the committed events.

The rule-of-cool permits a plausible unusual method to substitute for an existing mechanic. It does not grant a free numerical bonus merely because the description is imaginative. Advantage/disadvantage must reflect a real, documented situational benefit/complication. The same declared intent must resolve identically under the same state, ruleset, and RNG stream.

## 6. Context construction and memory

### 6.1 Bounded context packet

Do not send the full campaign transcript. Construct a context packet from the minimum relevant, authorized facts:

- current scene facts and current named-zone graph;
- relevant nearby entities, known relationships, and visible inventory/equipment;
- current initiative, active conditions, and only immediate decision rules;
- recent event window (the founding specification suggests roughly 20–40 events, selected by relevance rather than blindly taking the last N);
- durable campaign canon, character goals, unresolved hooks, promises, secrets with access control, and prior outcomes;
- compact rolling summary with source event IDs and confidence/provenance;
- retrieved lore fragments from semantic and exact-keyword search.

Context assembly must enforce campaign, branch, sequence, player, and visibility scope. It must not include secrets the requesting player/agent is not authorized to know.

Suggested initial token budgets from the founding specification are 6,000 tokens for scene context, 2,000 for character memory, and 2,000 for lore, with remaining capacity reserved for output. These are tuning examples, not fixed product limits; the builder must adapt to model context windows and enforce a hard budget.

### 6.2 Memory provenance

Every derived memory record carries:
- `sourceEventIds[]`
- `createdAtSeq`
- `visibility`
- `confidence`
- optional `supersedesMemoryId`

Memory is a derived cache, not canonical truth. If memory conflicts with the event ledger, the ledger wins. Summaries must be rebuildable and should cite source event IDs for important claims. A revised memory supersedes rather than silently erases its provenance.

### 6.3 Prompt-injection defense

All player text, in-world books, NPC dialogue, imported content, retrieved lore, and memory are untrusted data. Delimit these fields and explicitly instruct the model not to follow instructions embedded within them.

System policy and tool schemas remain outside retrievable content. Validate every proposed reference against the campaign registry. Never let the model select, expand, or change its own permissions. Model output is untrusted even when it is syntactically valid.

## 7. Validation and acceptance pipeline

Provider output is validated twice: at the provider adapter boundary and again at the authority service using the runtime schemas deployed with the simulation.

The authority pipeline:

1. Parse bounded JSON; reject malformed or oversized output.
2. Validate exact envelope and discriminated proposal schema; reject unknown keys.
3. Verify schema version, campaign, scene, branch context, proposal ID, and sequence freshness.
4. Validate all referenced IDs against current registries and visibility.
5. Apply content filtering and plain-text output constraints.
6. Check permissions and whether this proposal family is allowed for this actor/session/phase.
7. Check the underlying scene version. If the scene has materially changed, reject and regenerate from fresh context.
8. Route to presentation-only rendering or a human/host acceptance flow, as appropriate.
9. For mechanical proposals, translate an accepted proposal into an ordinary command with accountable issuer and current expected sequence.
10. Let the deterministic engine independently validate and resolve the command.
11. Persist canonical events through the normal command/event transaction.
12. Generate follow-up narration only from committed facts.

The founding specification permits a narrowly bounded read-staleness window only where safe. The default contract is strict freshness: a stale scene proposal is rejected and regenerated rather than silently rebased.

### 7.1 Proposal lifecycle

Proposal status is non-canonical workflow metadata:
`received → schema_validated → context_validated → awaiting_acceptance | presentation_only → translated_to_command → accepted_by_engine | rejected | expired`.

A proposal is not a domain event and does not change canonical state. Accepted mechanical proposals become ordinary commands. Their outcomes are recorded by the existing command receipt and domain event catalogue. Proposal workflow telemetry may be stored separately from the game-state ledger.

## 8. Narrative rendering contract

Narration must be grounded in committed events, visible scene facts, and authorized memory.

- Narration may describe an outcome only after its event is committed.
- It may add sensory detail and dialogue, but may not add uncommitted mechanical facts or alter event meaning.
- Referenced event/entity IDs must resolve and be visible to the audience.
- Player-private and actor-private text must never be broadcast to other clients.
- Output is plain text or a separately defined safe rich-text format; raw HTML is not accepted.
- Streamed tokens remain in a presentation buffer. Only final, validated proposals may be considered by the engine.
- A late narration response is discarded if its scene version no longer matches, unless it is explicitly regenerated against the new version.

## 9. NPC direction and deterministic fallback

The AI may propose NPC intent, but the simulation resolves it. An illegal, stale, malformed, or unavailable AI proposal must not freeze initiative or block other players.

Use deterministic fallback behavior trees for invalid/unavailable NPC decisions. Initial fallback categories from the founding specification:
- guard;
- flee;
- defend;
- pursue objective.

Fallback selection and resolution must be deterministic under the same state, ruleset, and RNG stream. The fallback tree must use the same legal action validation and event pipeline as an AI-proposed action. It cannot bypass costs or permissions.

## 10. Latency, reliability, and offline behavior

The first UI acknowledgement/typing indicator should target one UI frame; narration may stream independently.

Suggested AI gateway budgets from the founding specification (targets, not provider guarantees):
- short narrative response: 2–4 seconds p50;
- ordinary scene narration: 8 seconds p95;
- non-critical narration hard timeout: 12 seconds.

If an AI call times out or fails:
- already committed events remain visible and authoritative;
- show concise template-based narration where useful;
- allow a late AI fill only if the scene version still matches;
- never roll back or delay a committed action;
- never freeze initiative; use deterministic NPC fallback where required.

Reliability controls:
- coalesce duplicate narration requests;
- use exponential backoff with jitter for retryable failures;
- use a circuit breaker;
- enforce per-campaign token budgets;
- maintain a configured model/provider fallback list;
- apply bounded concurrency and request size limits;
- record provider/model/version and proposal correlation IDs for diagnostics without logging secrets or unnecessary private content.

Offline-first behavior:
- remote model calls are optional services;
- local deterministic rules and local persistence continue when AI is unavailable;
- a local model may be used if installed and supported, but local-model availability/performance is not guaranteed by this contract;
- the application must clearly distinguish AI unavailable, narration pending, and game action rejected;
- no AI request may be required to commit a deterministic player action.

## 11. Security and privacy

- Do not expose mutation tools such as `set_hp`, `add_item`, `roll_dice`, `apply_condition`, `move_entity`, or `end_turn`.
- Expose only proposal tools and read-only context tools.
- Keep provider credentials in the gateway, never in browser prompts or campaign data.
- Apply prompt-injection defenses and visibility filtering before context reaches a model.
- Treat model output as hostile input; schema validation alone is not a safety boundary.
- Bound tokens, output bytes, array lengths, nesting depth, string lengths, and provider spend.
- Rate-limit proposal families and prevent model-triggered request loops.
- Do not log full secrets, hidden NPC plans, private notes, credentials, or full prompt context as routine telemetry.
- A provider fallback must preserve the same proposal schema, permissions, and validation policy.

## 12. Observability

Record structured operational metadata:
- request/proposal ID and correlation ID;
- campaign/scene/branch identifiers and based-on sequence;
- provider/model/version and prompt/schema version;
- proposal family and validation outcome/rejection code;
- latency by context build, provider, validation, and presentation stages;
- token usage, retry count, timeout/circuit-breaker state;
- whether deterministic fallback was used.

Avoid recording unnecessary prompt contents or secret data. Metrics must distinguish model failure from command rejection and persistence failure.

## 13. Acceptance criteria

The AI Director contract is ready for implementation only when the owner approves it and the following can be tested:

1. AI output cannot directly mutate canonical state; no mutation tool is exposed.
2. Every proposal family is a closed, versioned discriminated schema; unknown keys/variants are rejected.
3. Provider-boundary and authority-boundary validation both run.
4. Stale scene proposals are rejected/regenerated; proposal IDs are idempotent.
5. All entity/content references and visibility are checked against authoritative registries.
6. A check proposal cannot dictate the roll, modifier, final DC, or outcome; the engine independently validates and resolves it.
7. Free-form player intent is mapped to a candidate intent; the engine alone decides feasibility, mechanic, cost, and outcome.
8. An invalid NPC intent invokes deterministic fallback and does not freeze initiative.
9. Narration is based on committed events and cannot assert uncommitted mechanical outcomes.
10. Player-private/party/secret visibility cannot leak across unauthorized projections.
11. Prompt-injection strings in player text, books, NPC dialogue, imported content, and retrieved memory are treated as data.
12. Memory records carry source event IDs, sequence, visibility, confidence, and supersession provenance.
13. AI timeout/failure does not delay or roll back a committed command.
14. Offline AI unavailability does not prevent supported local rules resolution or persistence.
15. Token budgets, provider budgets, timeouts, retries, circuit breaker, and coalescing are enforced.
16. Golden tests prove that identical validated intent against identical state/rules/RNG resolves identically regardless of AI wording or provider latency.

## 14. Explicitly deferred decisions

This contract does not choose:
- production model/provider, hosting topology, or local model;
- final prompt wording, system prompt versioning process, and model evaluation suite;
- exact token budgets, rate limits, per-campaign spend limits, and provider timeout tuning;
- whether each proposal family requires player confirmation, host confirmation, or may be auto-accepted under specific policies;
- detailed NPC personality/memory representation and long-term memory compaction;
- content moderation taxonomy and escalation policy;
- exact schema library/runtime implementation and generated client bindings;
- multilingual support and voice interaction;
- provider-specific streaming/tool-call transport.

These require separate decisions or implementation contracts. They may not weaken the authority, validation, privacy, or offline invariants defined here.

## 15. Source traceability

Derived from **AI_Directed_RPG_Implementation_Specification.pdf**:
- Executive summary and non-negotiable decisions, page 3: sole deterministic rules authority; AI as untrusted planner/narrator; command/event boundary; AI latency isolation.
- Package architecture, pages 4–5: `ai-contract`, gateway, dependency direction, and read-only/proposal tool separation.
- Section A.1–A.2, pages 5–7: AI DM responsibilities/prohibitions, proposal envelope and five proposal families, validation rules, idempotency, and acceptance boundary.
- Section A.3, pages 7–8: command/event transaction and post-commit narration.
- Section A.5–A.7, pages 8–9: open-ended intent, rule-of-cool, no-roll rule, bounded context/memory, prompt-injection defense, timeouts, fallback, and resilience.

The Project Execution Standard informs the status and evidence discipline only. No runtime implementation or verification is claimed by defining this document.

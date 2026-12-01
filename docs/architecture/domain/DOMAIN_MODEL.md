# Phase 0 — Canonical Domain Model

**Document ID:** RPG-DOMAIN-001  
**Version:** 0.2.0  
**Status:** Stabilized baseline — owner review required  
**Decision record:** Shared entity identity; flexible campaign composition; branded IDs  
**Scope:** Canonical domain vocabulary, relationships, invariants, and TypeScript-facing boundaries. This is not a complete rules implementation.

## 1. Purpose

Define stable identities and relationships before implementing the deterministic rules engine, persistence, or AI Director. The domain model is independent of UI frameworks, storage engines, AI providers, and transport protocols.

## 2. Authority and source basis

The founding AI-directed RPG specification establishes these constraints:

- Canonical state is authoritative at a committed ledger sequence.
- Commands request actions; domain events record validated and resolved facts.
- Projections are read models derived from canonical state and events.
- Only the deterministic engine may roll, calculate, validate, or mutate canonical game state.
- AI is an untrusted planner and narrator; it may propose, but never directly mutate state.
- Tactical space is represented by named zones and zone connections, not coordinates.
- Reactions are explicit, bounded, and serialized.
- Duplicate delivery must not duplicate command effects.
- Persistence acknowledgement follows transaction completion.
- Rewind creates a branch; historical ledger entries are not overwritten.

The choices recorded here (shared entity identity, flexible campaign structure, branded IDs) are project-owner decisions. Field-level shapes below are proposed contract details where the founding specification does not prescribe a schema.

## 3. Core modeling decisions

### 3.1 Shared entity identity with discriminated profiles

A game entity has exactly one stable `EntityId` and one shared identity record. Its profile is discriminated by the identity kind:

- `kind: "character"` pairs with exactly one `CharacterProfile`. The profile distinguishes player characters from non-player characters.
- `kind: "creature"` pairs with exactly one `CreatureProfile`.
- Control/ownership is not a separate identity. A player character may reference its owning `PlayerId`; NPCs and creatures do not acquire a player owner merely because they are actors.
- The profile references the shared `EntityId`; the runtime validator must enforce that it matches the enclosing identity.
- A player-character profile requires an owning `PlayerId`; a non-player-character profile cannot carry one.
- This baseline does not support simultaneous character and creature profiles on one entity. Profile conversion/migration is deferred.

This is the project's shared-identity design. It intentionally does not copy the founding specification's separate PC/NPC/monster identity hierarchy verbatim; those are represented as character-role and creature-profile distinctions under one entity identity.

### 3.2 Flexible campaign composition

A campaign may contain multiple worlds and multiple adventures. Each adventure belongs to exactly one world in the same campaign. A campaign has zero or one selected active adventure at a time.

The campaign's `activeAdventureId` is the canonical selected active adventure. If present, the referenced adventure must have status `active`, and no other adventure in that campaign may have status `active`. If absent, no adventure may have status `active`. A world may have no adventures; an adventure need not be active.

### 3.3 Branded IDs

Every domain identity uses a distinct branded string type. Branding prevents accidental cross-use at compile time; it is not runtime validation. External values must be parsed and validated before being cast to a branded ID.

The wire format and generator are not fixed by this contract. UUID-backed strings are acceptable internally, provided public TypeScript types remain branded and runtime validation checks the format and namespace.

### 3.4 Canonical ownership versus indexes

Parent IDs on child records express ownership and must resolve to the same campaign. Parent-side ID arrays are indexes for efficient aggregate loading. Where both are stored, they are redundant representations and must be validated for exact consistency; they must never be independently edited by UI or AI code.

## 4. Canonical concepts and relationships

| Concept | Responsibility | Key relationships |
|---|---|---|
| Campaign | Top-level play container, rules profile, content references, and branch index | Owns worlds, adventures, entities, branches |
| World | Persistent setting container | Belongs to a campaign; indexes locations |
| Adventure | Playable storyline/work unit | Belongs to one campaign and one world; indexes scenes |
| Entity identity | Stable identity shared by character/creature profiles | Belongs to one campaign |
| Character profile | Player-character or non-player-character data | References exactly one character-kind entity |
| Creature profile | Creature/stat-block data | References exactly one creature-kind entity |
| Location | Fictional place in a world | Belongs to a world; indexes named zones |
| Zone | Named tactical area | Belongs to a location; connects to adjacent zones |
| Scene | Dramatic/exploration context | Belongs to an adventure; indexes encounters |
| Encounter | Bounded tactical/rules-resolution context | Belongs to a scene; includes participants, their zones, and engagement relationships |
| Engagement | Explicit tactical relationship | Connects two encounter participants |
| Command | Request to attempt a state transition | Scoped to campaign, branch, expected sequence, and authority epoch |
| Domain event | Immutable fact emitted after validation/resolution | Ordered within a campaign branch |
| Branch | A history line rooted at a historical ledger sequence | Belongs to a campaign; may fork from another branch |
| Content pack reference | Versioned source of game content definitions | Referenced by campaign configuration |

## 5. Required invariants

### 5.1 Identity and ownership

1. Every ID is unique within its declared ID namespace; IDs are never reused.
2. Every referenced record must exist in the same campaign scope unless explicitly declared global content.
3. An entity's identity is stable across scenes, adventures, and worlds within the campaign.
4. A campaign's active adventure, when present, must be in that campaign's adventure index and must be the only adventure with status `active`.
5. Every adventure references exactly one world indexed by the same campaign.
6. Every location references a world in the same campaign; the world's location index must agree.
7. Every zone references a location in the same campaign; location zone indexes and zone ownership must agree.
8. Zone adjacency references valid zones in the same spatial context. Connections must not dangle.
9. A character-kind identity has exactly one character profile and no creature profile; a creature-kind identity has exactly one creature profile and no character profile.
10. The profile's `entityId` must equal its enclosing identity ID. A profile cannot silently create a second entity.
11. Encounter participants and their assigned zones must belong to the encounter's campaign and scene context.
12. Every engagement endpoint must identify two distinct participants in the same encounter; an engagement cannot connect an entity to itself.

### 5.2 Canonical state and history

1. Canonical state is the authoritative state at a committed ledger sequence.
2. UI and player-facing views are projections; they are not authoritative storage.
3. The rules engine accepts commands against a known branch sequence and authority epoch, then emits immutable, ordered domain events.
4. Rejected commands produce no partial mechanical mutation or partial resource spend.
5. Event sequence is monotonically increasing within a branch; a branch head identifies its latest committed sequence.
6. A branch fork records its source branch and source sequence. Historical entries are not edited or deleted.
7. Duplicate command delivery is handled through idempotency keys and command receipts/sequence checks.
8. Save acknowledgement is issued only after the underlying storage transaction completes.

### 5.3 Authority boundary

1. Only the deterministic rules engine may roll dice, calculate outcomes, validate mechanics, or mutate canonical mechanical state.
2. AI proposals are untrusted input and must be schema-validated, content-filtered, permission-checked, and converted into ordinary authorized commands before affecting state.
3. Narration may describe committed outcomes but cannot establish uncommitted mechanical facts.
4. AI work must not hold or block the rules lock.
5. Campaign-wide mechanical configuration is shared. Per-player settings may affect presentation, pacing, and disclosure, not the shared mechanical result.

### 5.4 Spatial model

1. No coordinate, tile, or hidden-grid model is part of the domain contract.
2. Tactical distance is based on named zones, zone connections, and range bands.
3. Encounter participants have an explicit current zone; zone occupancy is derived from participant placement rather than maintained as a second mutable list.
4. Engagement is represented as an explicit relationship between two encounter participants.
5. Zone features, hazards, cover, visibility, and environment are domain facts or rules inputs, not pixel positions.
6. Exact range-band calculation, zone scale, line-of-effect, cover resolution, and range overrides belong to the tactical/rules contract; this model does not invent their formulas.

## 6. Aggregate boundaries

- **Campaign aggregate:** campaign identity, rules profile reference, shared mechanical dials, world/adventure/entity/branch indexes, optional active adventure, and versioned content-pack references.
- **World aggregate:** world metadata and location index.
- **Adventure aggregate:** adventure metadata, world reference, scene index, and progression status.
- **Entity aggregate:** shared identity and exactly one matching specialized profile.
- **Scene/encounter state:** scene context, encounter index, participant placement, and engagement relationships. The rules engine owns mechanical transitions.
- **Ledger aggregate:** append-only events, command idempotency receipts, sequence metadata, authority epoch, and branch ancestry.

These are logical aggregate boundaries. Physical persistence partitioning and transaction boundaries are not finalized here.

## 7. Command and event envelope requirements

A command envelope includes:
- branded command, campaign, and branch IDs;
- command discriminant and validated payload;
- issuer/actor and authorization context;
- expected branch sequence and authority epoch;
- idempotency key;
- creation metadata and schema version.

An AI proposal is not itself an authorized game command. After validation and authorization, it may be translated into an ordinary command with an accountable issuer.

A domain event envelope includes:
- branded event, campaign, and branch IDs;
- monotonically increasing branch sequence and authority epoch;
- event discriminant and typed payload;
- originating command ID when command-caused;
- causal event references where applicable;
- rules/config revision and schema version;
- committed timestamp.

The event catalogue must be a discriminated union. Reducers must handle it exhaustively. Generic arbitrary-field patch events (for example, `PATCH_ENTITY`) are prohibited. The detailed command/event catalogue and reaction-window schema are follow-on Phase 0 contracts.

## 8. Content and rules profile

A campaign references exactly one rules profile/version and a versioned set of content packs. Mechanical dials are campaign-wide. Presentation preferences are per-player and must not alter outcomes.

Content definitions must carry provenance/licensing metadata. The project's compatibility target does not grant permission to reproduce non-SRD sourcebook text or proprietary assets. Content pack licensing and attribution rules remain a separate required contract.

## 9. TypeScript contract map

- `ids.ts` — branded ID types and type-level constructors.
- `model.ts` — canonical record interfaces, discriminated entity union, and relationships.
- `command.ts` — command envelope.
- `event.ts` — event envelope and branch metadata.
- `index.ts` — public exports.

These are compile-time contracts only. Runtime schemas, parsers, validation errors, persistence DTOs, migrations, and exhaustive command/event unions remain separate work.

## 10. Explicitly deferred decisions

- Exact field catalogs for character sheets, creature statistics, inventory, spells, conditions, and resources.
- Rules profile schema and complete 2024 rules implementation.
- Full command and discriminated event catalogue.
- Runtime validation library, strict schema policy, and schema migration strategy.
- ID wire format and generation implementation.
- Detailed tactical scale/range-band algorithms, cover/line-of-effect rules, and range overrides.
- Full engagement lifecycle and reaction-window semantics.
- Branch merge policy (branch creation/forking is required; merging is not assumed).
- Multiplayer identity, authentication, permissions, and authority lease/fencing implementation.
- Content-pack manifest and licensing metadata schema.
- Storage schema, transaction boundaries, snapshots, and migration policy.
- Profile conversion and cross-kind entity migration.

## 11. Review findings resolved in this revision

| Finding | Resolution |
|---|---|
| Optional character and creature profiles allowed invalid empty/both-profile entities | Replaced with a discriminated union requiring exactly one matching profile |
| Campaign active adventure could disagree with adventure status or allow multiple active adventures | Defined selected-active semantics and consistency invariant |
| Campaign type did not actually contain its content-pack references | Added content-pack references to Campaign |
| Encounter listed participants and zones but did not locate each participant | Added explicit participant-to-zone placement; occupancy is derived |
| Scene/encounter relationship was one-sided and ambiguous | Scene indexes encounters; each encounter points back to its scene |
| Command envelope lacked authority epoch and used an ambiguous sequence name | Added authority epoch and explicitly named expected branch sequence |
| AI proposal was represented as a command issuer authority | AI proposals must first be validated/authorized and translated into ordinary commands |
| Event envelope omitted authority/config/rules/causality metadata and did not state discriminated-union requirement | Added envelope requirements and exhaustive-union rule |
| Aggregate indexes duplicated child ownership references without consistency rules | Defined parent indexes as validated indexes, not independent mutable truth |

## 12. Stabilization acceptance criteria

- [x] Shared identity and specialized profiles are structurally discriminated.
- [x] Campaign/world/adventure relationships support the approved flexible structure.
- [x] Domain identity types are branded.
- [x] No coordinate grid is present.
- [x] Command/event envelope requirements include ordering, idempotency, branch, and authority context.
- [x] AI cannot directly mutate canonical state.
- [x] Tactical participants have explicit zone placement.
- [ ] Runtime schemas and boundary validators are implemented.
- [ ] TypeScript contracts compile under strict settings.
- [ ] Project owner approves the field-level contract.

**Current status:** Stabilized design draft; implementation and owner approval gates remain open.

# Phase 0 — Canonical Domain Model

**Document ID:** RPG-DOMAIN-001  
**Version:** 0.1.0  
**Status:** Initial contract — review required  
**Decision record:** Shared entity identity; flexible campaign composition; branded IDs  
**Scope:** Canonical domain vocabulary and TypeScript-facing boundaries. This is a contract, not a complete rules implementation.

## 1. Purpose

Define the stable identities and relationships used by the application before implementing the deterministic rules engine, persistence, or AI Director. The domain model is independent of UI frameworks, storage engines, AI providers, and transport protocols.

## 2. Authority and source basis

The founding AI-directed RPG specification establishes these constraints:

- Canonical state is authoritative at a committed ledger sequence.
- Commands request actions; domain events record validated and resolved facts.
- Projections are read models derived from canonical state and events.
- Only the deterministic engine may roll, calculate, validate, or mutate canonical game state.
- AI is an untrusted planner and narrator; it may propose, but never directly mutate state.
- Tactical space is represented by named zones and graph topology, not coordinates.
- Reactions are explicit, bounded, and serialized.
- Duplicate delivery must not duplicate command effects.
- Rewind creates a branch; historical ledger entries are not overwritten.

The choices recorded here (shared entity identity, flexible campaign structure, branded IDs) are project-owner decisions. Field-level shapes below are proposed contract details where the founding specification does not prescribe a schema.

## 3. Core modeling decisions

### 3.1 Shared entity identity

A game entity has one stable `EntityId` and one shared identity record. Specialized character and creature profiles hold their respective data and reference that identity. A character or creature must not acquire a second identity merely because its role or profile changes.

- A **character** profile represents a person-like game actor, including player characters and non-player characters.
- A **creature** profile represents a creature stat profile used by the simulation.
- Whether a character is player-controlled or AI/world-controlled is an ownership/control concern, not a separate identity system.
- This initial type surface permits one profile discriminator per entity. Simultaneous dual profiles and profile migration rules are deferred.

### 3.2 Flexible campaign composition

A campaign owns collections of worlds and adventures. Each adventure belongs to exactly one world. The campaign may have zero or one active adventure at a time. This permits multiple adventures in one world, multiple worlds in one campaign, or both.

The model does not require every world to have an adventure, nor every adventure to be active. An adventure's world reference must resolve within the same campaign.

### 3.3 Branded IDs

Every domain identity uses a distinct branded string type. IDs are opaque outside their owning domain. Runtime parsing/validation is required at external boundaries; TypeScript branding alone is not runtime validation.

ID generation format is intentionally not fixed here. UUID-backed strings are acceptable internally, provided the public TypeScript types remain branded and values are validated.

## 4. Canonical aggregates and records

| Concept | Responsibility | Key relationships |
|---|---|---|
| Campaign | Top-level play container and shared rules profile | Owns worlds, adventures, campaign entities, branches |
| World | Persistent setting container | Belongs to a campaign; contains locations |
| Adventure | A playable storyline/work unit | Belongs to one campaign and one world; contains scenes |
| Entity | Shared identity for a game actor | May have a character profile or creature profile |
| Character profile | Character-specific game data | References one Entity |
| Creature profile | Creature/stat-block data | References one Entity |
| Location | Fictional place in a world | Contains or references named zones |
| Zone | Named tactical area | Belongs to a spatial context; links to adjacent zones |
| Scene | Current dramatic/exploration context | Belongs to an adventure; may reference a location and encounter |
| Encounter | Bounded rules-resolution context | Belongs to a scene; references participating entities and zones |
| Command | Request to attempt a state transition | Scoped to campaign and expected sequence |
| Domain event | Immutable fact emitted after validation/resolution | Ordered within a campaign branch |
| Branch | A history line rooted at a ledger sequence | Belongs to a campaign; may fork from another branch |
| Content pack | Versioned source of game content definitions | Referenced by campaign configuration |

## 5. Required invariants

### 5.1 Identity and ownership

1. Every ID is unique within its declared ID namespace; IDs are never reused.
2. Every referenced record must exist in the same campaign scope unless explicitly declared global content.
3. An entity's identity is stable across scenes, adventures, and worlds within the campaign.
4. A campaign's active adventure, when present, must be one of that campaign's adventures.
5. Every adventure references exactly one world owned by the same campaign.
6. Zone adjacency references zones in the same spatial context. The graph must not contain dangling edges.
7. Character and creature profile references must point to an existing entity and may not silently create a second entity.

### 5.2 Canonical state and history

1. Canonical state is the authoritative state at a committed ledger sequence.
2. UI and player-facing views are projections; they are not authoritative storage.
3. The rules engine accepts commands against a known sequence and emits immutable, ordered domain events.
4. Rejected commands produce no partial mechanical mutation.
5. Event order is stable and sequence-checked.
6. Rewind forks a new branch from a prior committed sequence; it never edits or deletes prior branch history.
7. Duplicate command delivery is handled through idempotency keys and sequence checks.

### 5.3 Authority boundary

1. Only the deterministic rules engine may roll dice, calculate outcomes, validate mechanics, or mutate canonical mechanical state.
2. AI proposals are untrusted input and must be schema-validated, content-filtered, permission-checked, and converted into ordinary commands before affecting state.
3. Narration may describe committed outcomes but cannot establish uncommitted mechanical facts.
4. AI work must not hold or block the rules lock.
5. Campaign-wide mechanical configuration is shared. Per-player settings may affect presentation, pacing, and disclosure, not the shared mechanical result.

### 5.4 Spatial model

1. No coordinate, tile, or hidden-grid model is part of the domain contract.
2. Tactical distance is represented by named zones, zone graph topology, and range bands.
3. Zone features, hazards, cover, and engagement are domain facts or rules inputs, not pixel positions.

## 6. Aggregate boundaries

- **Campaign aggregate:** campaign identity, rules profile reference, shared mechanical dials, membership/ownership references, world/adventure indexes, active adventure, content-pack references, and branch heads.
- **World aggregate:** world metadata and location index.
- **Adventure aggregate:** adventure metadata, world reference, scene index, and progression status.
- **Scene/encounter state:** scene context and encounter simulation references. The rules engine owns mechanical transitions within an encounter.
- **Entity aggregate:** shared identity plus separately typed character/creature profiles.
- **Ledger aggregate:** append-only events, command idempotency records, sequence metadata, and branch ancestry.

Aggregate persistence boundaries and transaction partitioning are not finalized by this document.

## 7. Command and event envelope requirements

A command envelope must include:
- branded `CommandId` and `CampaignId`;
- command type and validated payload;
- actor/issuer identity and authorization context;
- target branch;
- expected campaign/branch sequence;
- idempotency key;
- creation metadata.

A domain event envelope must include:
- branded `EventId`, `CampaignId`, and `BranchId`;
- monotonically increasing sequence within the branch;
- originating `CommandId`;
- event type and validated payload;
- schema version and committed timestamp.

The command/event payload catalog, reaction-window schema, and complete serialization format are Phase 0 follow-on contracts; this document only fixes the envelope requirements.

## 8. Content and rules profile

A campaign references one rules profile and a versioned set of content packs. Mechanical dials are campaign-wide. Presentation preferences are per-player and must not alter outcomes.

Content definitions must carry provenance/licensing metadata. The project's compatibility target does not grant permission to reproduce non-SRD sourcebook text or proprietary assets. Content pack licensing and attribution rules remain a separate required contract.

## 9. TypeScript contract map

- `ids.ts` — branded ID types and explicit type-level constructors.
- `model.ts` — canonical record interfaces and relationships.
- `command.ts` — command envelope.
- `event.ts` — event envelope and branch metadata.
- `index.ts` — public exports.

These are compile-time contracts only. Runtime schemas, parsers, validation errors, persistence DTOs, and migration logic are not yet implemented.

## 10. Explicitly deferred decisions

- Exact field catalogs for character sheets, creature statistics, inventory, spells, conditions, and resources.
- Rules profile schema and complete 2024 rules implementation.
- Full command and event type catalog.
- Runtime validation library and schema versioning strategy.
- ID wire format and generation implementation.
- Branch merge policy (branch creation/forking is required; merging is not assumed).
- Multiplayer identity, authentication, permissions, and host epoch details.
- Content-pack manifest and licensing metadata schema.
- Storage schema, transaction boundaries, snapshots, and migration policy.
- Whether an entity may simultaneously carry both specialized profiles and the rules for profile conversion.

## 11. Phase 0 acceptance criteria for this contract

- [ ] Shared identity and specialized profiles are unambiguous.
- [ ] Campaign-to-world-to-adventure relationships support the approved flexible structure.
- [ ] All domain identity types are branded.
- [ ] No coordinate grid is present in the model.
- [ ] Command/event envelopes carry ordering, idempotency, and branch context.
- [ ] Authority boundaries prevent AI from directly mutating canonical state.
- [ ] Runtime validation and persistence follow-on contracts are specified.
- [ ] TypeScript contracts compile under strict settings once a package/build configuration is established.

**Current status:** Initial contract drafted. Not yet verified by compilation or runtime tests.

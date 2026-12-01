# Phase 0 — Runtime Validation Contract

**Document ID:** RPG-RUNTIME-VALIDATION-001  
**Version:** 0.1.0  
**Status:** Defined design draft — owner review and implementation pending  
**Scope:** Runtime parsing, structural validation, cross-record invariants, trust boundaries, version handling, and validation failure behavior for domain inputs. This document defines the validation contract; it does not implement schemas, reducers, rules resolution, or persistence.

## 1. Purpose

TypeScript types and branded IDs provide compile-time assistance only. They do not validate JSON, browser storage, network messages, AI responses, imported content, or data restored from an older save.

Runtime validation is required before external or persisted data is admitted to trusted application services. The validator must distinguish:
- structurally invalid data;
- structurally valid data with invalid domain relationships;
- valid data submitted by an unauthorized issuer;
- valid and authorized requests that fail current game-rule preconditions;
- operational failures such as unavailable storage.

These are different failure classes and must not be collapsed into one generic error.

## 2. Authority and source requirements

The founding implementation specification requires runtime validation for:
- network messages;
- AI tool/proposal payloads;
- content JSON;
- migrations.

It recommends Zod or TypeBox/Ajv for runtime validation. It also requires AI output to be validated at the provider boundary and validated again in the authority service using the runtime schema used by simulation.

The same specification requires unknown AI proposal keys and invalid enum values to be rejected; referenced IDs to be checked against campaign registries and visibility; text to be rendered as escaped plain text; and dice expressions to be parsed by the engine's own bounded grammar.

The Project Execution Standard additionally requires migrations to define accepted old/new shapes, malformed/missing/duplicate/unsupported-field behavior, deterministic mapping, idempotency, source mutation policy, recovery, provenance, and old-save round-trip tests.

## 3. Validation architecture

Validation is a sequence of gates. A value does not become trusted merely because an earlier layer accepted it.

### Gate 1 — Transport and resource limits

Validate before expensive parsing or domain work:
- message/frame size and payload byte limits;
- maximum nesting depth, array length, object key count, and string length;
- supported encoding and valid JSON syntax;
- request rate and applicable abuse limits at the transport/authority boundary.

Limits must be centrally configured, documented, and tested. They must be high enough for legitimate campaign/content records but bounded against denial-of-service inputs. Exact numeric limits are a configuration decision and are not invented in this contract.

### Gate 2 — Versioned structural schema

Parse unknown input as `unknown`; never cast network/storage/AI JSON directly to a domain interface.

Validate:
- required fields and exact primitive types;
- closed discriminants and enum values;
- arrays, object shapes, nullable/optional distinctions;
- numeric finiteness, integer requirements, and declared bounds;
- timestamp syntax and normalized representation;
- schema version and supported version range;
- unknown-key policy.

For canonical commands, events, AI proposals, and content definitions, unknown keys are rejected by default. Any forward-compatible extension must use an explicit versioned extension field with its own schema; arbitrary extra keys are not silently accepted.

A successful parse returns a newly constructed, normalized value. It must not mutate the caller's input object.

### Gate 3 — Domain relationship validation

After structural parsing, validate invariants that require more than one record or a campaign registry:
- every referenced record exists and is in the expected campaign/world/adventure/scene/encounter scope;
- parent-child ownership references and parent-side index arrays agree exactly;
- entity identity kind matches exactly one specialized profile, and profile.entityId matches identity.id;
- player-character profiles have a valid PlayerId; non-player-character profiles do not carry one;
- campaign activeAdventureId and adventure statuses agree, with no more than one active adventure;
- each adventure's world belongs to the same campaign;
- location/world, zone/location, scene/adventure, encounter/scene references resolve correctly;
- zone adjacency resolves within the valid spatial context;
- encounter participant zone placements resolve to valid zones in the same encounter context;
- engagement endpoints are distinct participants in the same encounter;
- branch parent/fork metadata and referenced source sequence are valid;
- event sequence, branch head, authority epoch, and causal event references are consistent with the ledger context.

These checks use authoritative registries/state loaded for the relevant campaign and branch. A client-provided lookup result is never sufficient proof that a reference exists or is visible.

### Gate 4 — Authentication and authorization

Schema validity does not grant permission.

The authority must independently verify:
- authenticated user/session identity;
- campaign membership and role;
- issuer authority (`player | host | system`);
- actor ownership/control and whether the issuer may act for that actor;
- target visibility and permission to reference it;
- command-specific host/system restrictions;
- current authority epoch and expected branch sequence.

AI is not an issuer authority. An AI proposal must be associated with the user/host/system authority that accepts and submits the resulting ordinary command.

### Gate 5 — Rules preconditions

Only after parsing, domain-reference checks, and authorization does the deterministic rules engine validate game-state preconditions: action economy, range, target legality, equipment, resources, conditions, turn/reaction permissions, and other applicable rules.

A structurally valid and authorized command may still be rejected by the rules engine. Validation must not spend resources or partially mutate state.

### Gate 6 — Commit-boundary validation

Before appending events, validate the complete proposed event batch:
- every event matches the closed event schema;
- event payloads represent resolved facts and legal values;
- sequence numbers are contiguous and based on the current branch head;
- all command-caused events reference the command;
- causal event references resolve to valid earlier/current-batch events;
- authority epoch, ruleset version, and config revision match the execution context;
- applying the full batch through the pure reducer succeeds;
- the resulting state satisfies required aggregate invariants.

Only then may the complete batch, command receipt, and associated ledger metadata be committed atomically.

## 4. Schema ownership and package boundaries

Runtime schemas have one authoritative definition per contract. Types may be inferred from schemas or checked against them; a second hand-maintained schema/type definition must not drift silently.

Recommended package responsibilities:

| Package/boundary | Validation responsibility |
|---|---|
| `domain` | Pure domain types, branded IDs, domain invariants and reusable schema contracts; no DOM or UI dependency |
| `protocol` | Network envelope and transport message schemas; protocol version compatibility |
| `ai-contract` | Strict versioned AI proposal schemas and proposal-specific constraints |
| `content-schema` | Content pack, ability, spell, item, monster, and other content JSON schemas |
| `simulation` | Command-specific authorization context, rules preconditions, deterministic resolution, event-batch validation |
| `content-tooling` | Import-time content validation, pack compilation, migration validation |
| Persistence adapter | Save envelope, snapshot, ledger record, and migration validation before trusted restoration |

No UI or AI package may import state-mutation functions. The AI contract package may describe proposals but cannot create canonical commands or events by itself.

### 4.1 Runtime library

The founding specification names **Zod or TypeBox/Ajv** as acceptable options; it does not mandate one. For this TypeScript-first application, Zod is the proposed default because schemas can be colocated with inferred TypeScript types and used in browser/worker boundaries. This is a recommendation, not an approved dependency decision.

Before implementation, record the selected library and exact tested version in the lockfile. Keep domain validation pure and independent of browser APIs. If TypeBox/Ajv is selected instead, preserve the same contract and test requirements.

## 5. Contract-specific rules

### 5.1 Branded IDs

Branded TypeScript IDs are not runtime proof. Each ID must be parsed by its own schema/parser before it is cast to the corresponding brand.

- Reject empty, whitespace-only, overlong, malformed, or otherwise unsupported values.
- Verify namespace/type using the adopted ID wire-format policy.
- Check uniqueness in the declared namespace when creating records.
- Resolve foreign keys against the authoritative campaign/branch registry.
- Never reuse an ID already present in canonical history.

The current domain model deliberately leaves the ID wire format/generator undecided. Therefore, this contract does not invent a UUID or prefix format. A concrete namespace-format validator is blocked on that decision; the parser interface and cross-reference checks can still be specified independently.

### 5.2 Commands

The wire-level command envelope must be narrowed to the closed `GameCommand` discriminated union from the command catalogue.

Validate:
- envelope schema version and command discriminant;
- command-specific payload schema, with unknown keys rejected;
- campaign/branch/command IDs and idempotency key;
- expected branch sequence and authority epoch as non-negative safe integers;
- issuer authority and required identity combinations;
- payload-specific collection/string/numeric bounds;
- references and command-specific authorization.

Unknown command types fail closed with a stable `UNKNOWN_COMMAND` result. They are not passed through as generic commands.

Idempotency is checked by the authority against a stored command receipt. Reuse of the same key with a different canonical command body is an `IDEMPOTENCY_CONFLICT`. A true duplicate returns the original receipt and does not execute again.

### 5.3 Events

Events must be narrowed to the closed event union. Validate each event and the entire batch, not only individual event objects.

Validate:
- event type and payload schema;
- event/campaign/branch IDs;
- safe integer sequence and authority epoch;
- optional commandId rules for command-caused versus explicitly system-originated events;
- causal references;
- config revision, ruleset version, commit timestamp, schema version;
- legal ordering and reducer applicability in the current branch context.

Unknown event types fail closed. There is no generic patch event or fallback reducer.

### 5.4 AI proposals

Treat every model response as untrusted, including tool calls that claim to use a JSON schema.

Required two-stage validation:
1. Provider adapter validates the raw response against the versioned proposal schema.
2. Authority service independently validates the proposal again before considering it for acceptance or command translation.

Additionally:
- reject unknown keys and invalid enum values;
- require proposal schema version and idempotent proposal ID;
- check basedOnSeq against current scene state or the explicitly configured narrow staleness allowance; reject stale proposals when the scene changed;
- resolve every entity, zone, ability, feature, item, and event reference against authoritative registries and agent visibility;
- validate DCs against the configured range (default 5–30 in the founding specification; custom range must itself be bounded and validated);
- parse dice expressions only with the engine's bounded dice grammar (the founding spec gives an example limit of no more than 20 dice per packet);
- treat text, rationale, and stakes as plain text; escape on rendering and never interpret as HTML, URL, executable code, or SQL;
- enforce campaign secrecy and per-player visibility;
- allow proposals to suggest consequences but never to commit mechanical effects.

Narrative proposals may only describe committed facts and permitted fictional framing. They cannot create inventory, change HP/resources/conditions/positions, assert rolls, or establish an uncommitted hidden-world fact.

### 5.5 Content JSON

Content import validates the complete pack before it becomes available to campaigns:
- manifest and schema version;
- stable content IDs and uniqueness;
- required fields, enumerations, and bounded numeric/dice definitions;
- references between content records;
- effect/condition/ability definitions against the supported declarative grammar;
- provenance and licensing metadata required by the content pipeline;
- unsupported features, unknown executable fields, and unsafe expressions.

Content effects are declarative data interpreted by a pure evaluator. Never evaluate imported strings with `eval`, `Function`, or equivalent dynamic code execution. Unsupported content fails closed or is reported as explicitly unsupported; it must not be treated as a successful effect.

### 5.6 Saves, snapshots, and migrations

Restored data is untrusted until validated, even when it originated from the app's own storage.

A save envelope must identify format/schema version, campaign/branch, ruleset and content versions, snapshot sequence, and ledger range/provenance. Validate snapshot shape and ledger events, then verify that the snapshot sequence and replay range are consistent.

Migration requirements:
- explicit source and target versions;
- accepted source shapes and validation policy;
- deterministic mapping/defaults;
- defined behavior for malformed, missing, duplicate, and unsupported fields;
- idempotent repeated import/migration behavior;
- source object remains unchanged; migration creates a new result;
- rollback/recovery path and preserved source save;
- version/provenance record;
- old-save fixtures and round-trip tests.

Never silently discard unknown data, change a campaign's rules profile, fabricate missing resources/items, or overwrite the source save. If data cannot be safely migrated, preserve it and return a typed unsupported/migration-required result.

## 6. Validation result and error contract

Validation functions return typed results; they do not throw arbitrary exceptions for expected invalid input.

Suggested shape:

- success: normalized parsed value, schema version, warnings (normally empty);
- failure: stable error code, boundary, JSON path, safe message, optional expected/received metadata.

Do not include secrets, credentials, hidden campaign data, full AI prompt context, or private player data in client-visible errors or logs.

Error classes:
- `MALFORMED_INPUT` — invalid JSON/encoding/shape;
- `UNSUPPORTED_SCHEMA_VERSION` — schema version not supported;
- `UNKNOWN_DISCRIMINANT` — unknown command/event/proposal/content kind;
- `UNKNOWN_FIELD` — forbidden extra field;
- `INVALID_VALUE` — primitive, enum, range, or format invalid;
- `INVALID_REFERENCE` — reference absent or out of scope;
- `INVARIANT_VIOLATION` — cross-record/domain invariant failed;
- `UNAUTHORIZED` — authenticated issuer lacks permission;
- `STALE_CONTEXT` — sequence, authority epoch, or proposal context is stale;
- `IDEMPOTENCY_CONFLICT` — idempotency key reused with different content;
- `UNSUPPORTED_CONTENT` — validly shaped but unsupported content feature;
- `MIGRATION_REQUIRED` — stored data needs an explicit migration;
- `RESOURCE_LIMIT_EXCEEDED` — bounded payload/collection/depth limit exceeded.

Game-rule rejections such as out-of-range or insufficient resource remain command/rules results, not schema-validation errors. Storage/network failures remain operational errors, not validation errors.

## 7. Determinism, safety, and privacy

- Validators are pure: same input and validation context produce the same result.
- Validation must not roll dice, consume resources, mutate state, call AI, or perform network requests.
- Time-dependent checks receive an explicit clock/context value; do not read ambient wall-clock time inside pure domain validators.
- Never trust client-supplied permission, visibility, ruleset, content registry, sequence, or authority facts without authoritative comparison.
- Normalize only where the schema explicitly defines normalization. Do not silently repair malformed commands or alter player intent.
- Do not log raw credentials, private proposal text, hidden facts, or entire save payloads by default.
- Fail closed for unknown command/event/content semantics. Preserve recoverable source data on migration failures.

## 8. Required test evidence

The implementation is not complete until tests cover the actual production validation entry points, not only isolated schema helpers.

Minimum evidence:
- valid fixtures for every command/event discriminant;
- invalid/missing/extra fields and invalid enum values;
- malformed JSON, wrong primitive types, NaN/infinity, unsafe integers, excessive lengths/depth/collections;
- branded-ID parser and wrong-namespace/reference tests;
- cross-campaign and dangling references;
- all domain model invariants, including entity/profile match, campaign active adventure, aggregate indexes, encounter zone placement, and engagement endpoints;
- stale sequence/authority epoch, duplicate delivery, and idempotency-key conflict;
- AI provider-boundary and authority-boundary double-validation tests;
- stale AI proposal, hidden reference, invalid DC, invalid dice grammar, and unsafe text/rendering cases;
- event batch sequence, causality, exhaustive reducer, and atomic rejection tests;
- content pack reference, limit, and unsupported-effect tests;
- save restore, migration idempotency, source immutability, malformed legacy fixture, and round-trip tests;
- property-based/fuzz tests for parsers and untrusted JSON boundaries where practical.

Tests must prove rejected commands do not partially spend actions/resources and no rejected/invalid event batch changes canonical state. Test evidence must identify the exact commit and distinguish unit, integration, replay, and end-to-end coverage.

## 9. Explicitly unresolved decisions

- Runtime library selection (Zod recommended; TypeBox/Ajv remains acceptable).
- Exact numeric payload, string, nesting, and collection limits.
- ID wire format and namespace encoding; required before concrete ID-format validation.
- Exact save envelope, snapshot, and ledger serialization formats.
- Detailed migration registry, supported-version window, and recovery UX.
- Exact command/event schema versions and compatibility/deprecation policy.
- Full per-command/per-event payload schemas and cross-record validation registry.
- Logging/telemetry retention and redaction policy.

These are recorded as decisions to resolve before implementation where they affect schemas or security. This document does not silently choose them.

## 10. Acceptance criteria

- [x] Validation layers and trust boundaries are defined.
- [x] Network, AI, content, command/event, and persistence validation responsibilities are assigned.
- [x] Structural and cross-record validation are distinguished from authorization and rules preconditions.
- [x] Unknown command/event/proposal fields and discriminants fail closed by default.
- [x] AI double-validation and proposal restrictions are specified.
- [x] Migration safety requirements are defined.
- [x] Typed validation failure classes and minimum test evidence are specified.
- [ ] Owner approves runtime library and unresolved limits/ID format.
- [ ] Runtime schemas/parsers and domain invariant validators are implemented.
- [ ] Production entry-point, migration, replay, and security tests pass.

**Current status:** Runtime validation contract defined as a design draft; no validator code or tests have been implemented by this task.

# Phase 0 — Architecture Dependency Map

**Document ID:** RPG-ARCH-DEPENDENCY-001  
**Version:** 0.1.0  
**Status:** Defined target architecture — owner review and implementation mapping pending  
**Scope:** Package boundaries, allowed dependency direction, runtime responsibilities, data/control flows, and architectural invariants. This is a target-state map, not a claim that all listed packages or applications currently exist in the repository.

## 1. Purpose

This map consolidates the founding implementation specification and the current Phase 0 domain, command/event, offline persistence, and AI Director contracts into one dependency view.

It answers four questions:

1. Which modules own which responsibilities?
2. Which modules may depend on which other modules?
3. How do player commands, AI proposals, canonical events, persistence, and projections flow at runtime?
4. Which dependency directions and authority boundaries must never be violated?

The architecture is greenfield, browser-first, offline-first, and designed for deterministic local solo play with optional online co-op and optional remote/local AI.

## 2. Architectural invariants

1. **Domain independence:** domain types and contracts have no dependency on UI, browser APIs, storage, transport, or AI.
2. **Deterministic authority:** only the deterministic simulation/rules path validates and resolves game mechanics and produces canonical state transitions.
3. **Command/event separation:** commands request actions; committed domain events record validated facts.
4. **AI is untrusted:** AI may interpret, narrate, and propose. It cannot mutate canonical state or call mutation tools.
5. **Persistence is durable history:** the append-only ledger is authoritative history; snapshots accelerate replay and do not replace it.
6. **Commit before narration:** accepted actions are resolved and durably committed before optional AI narration; AI latency never holds the rules lock.
7. **Offline-first:** local rules, supported gameplay, and local persistence do not require network or remote AI.
8. **Transport is not authority:** WebSocket/WebRTC messages carry intents, events, and patches; they do not redefine game rules or grant write authority.
9. **Content is data:** content packs are schema-validated data with pinned versions, never executable scripts.
10. **No hidden dependency cycles:** packages depend inward through explicit contracts; infrastructure adapters implement interfaces rather than becoming domain dependencies.

## 3. Logical package and application map

### 3.1 Target repository layout

```text
/apps
  /web
    SolidJS shell, routes, UI, local session adapter
  /authority-server
    authentication, room/session authority, AI gateway, WSS endpoint
  /content-tooling
    content validation, pack compiler, migration/authoring CLI

/packages
  /domain
    branded IDs, canonical entities, campaigns, commands, events,
    branch vocabulary, pure state reducers and domain contracts
  /content-schema
    schemas and validated references for content-pack data
  /rules
    deterministic d20 resolution, action economy, combat, conditions,
    movement/zones, rests, progression, damage and effect resolution
  /simulation
    command authorization/precondition orchestration, deterministic
    command execution, encounter scheduler, reaction windows, event batches
  /ai-contract
    versioned AI proposal schemas, intent/proposal types, validation
    contracts and prompt/tool definitions without mutation functions
  /persistence
    repository interfaces, ledger/snapshot contracts, schema versions,
    migrations, replay and backup/import-export contracts
  /protocol
    network message schemas, version negotiation, patch encoding,
    sequence/authority-epoch synchronization
  /ui-model
    audience-safe projections, selectors, view models and UI-facing patches

/workers
  /save-worker
    IndexedDB, replay, snapshotting, archive, backup/import-export
  /simulation-worker
    expensive simulation/preview calculations where appropriate
  /search-worker
    content and campaign-memory indexing
```

This is the founding specification's proposed package topology, refined to reflect the Phase 0 contracts. Exact package names and folder placement remain subject to owner approval before implementation.

### 3.2 Responsibility matrix

| Module | Owns | Must not own |
|---|---|---|
| `domain` | Canonical vocabulary, branded IDs, command/event types, invariants, pure reducers | UI, IndexedDB, network, provider calls, framework APIs |
| `content-schema` | Runtime schemas and semantic validation for content definitions | Runtime game-state mutation or content execution |
| `rules` | Deterministic mechanics, RNG consumption contract, calculations and legality rules | AI/provider calls, UI, persistence implementation |
| `simulation` | Command pipeline, precondition orchestration, event batch production, encounter/reaction scheduling | Direct browser storage, model-provider SDKs, rendering |
| `ai-contract` | Proposal envelopes, proposal variants, validation schemas, prompt/tool contract | Canonical mutation functions, direct event append |
| `persistence` | Storage abstractions, ledger/snapshot formats, migrations, replay contract | Gameplay rules, UI presentation, AI decisions |
| `protocol` | Versioned wire messages, transport validation, patches and resync envelopes | Rules resolution, hidden-state policy decisions outside authority |
| `ui-model` | Audience-filtered projections, selectors, display-oriented state | Canonical state ownership, rules calculations |
| `web` | Accessible presentation, user input, local session coordination | Direct mutation of canonical state or direct IndexedDB access |
| `authority-server` | Authentication, session/host authority, orchestration, AI gateway and transport endpoint | Reimplementing mechanics or trusting client/AI outcomes |
| `save-worker` | IndexedDB adapter, serialization, replay/snapshot/archive/import/export execution | Gameplay decisions or UI rendering |
| `simulation-worker` | Off-main-thread expensive deterministic previews/simulation tasks | Independent authority or persistence commits unless explicitly delegated |
| `search-worker` | Rebuildable indexes and retrieval | Canonical memory facts or hidden-state authorization |
| `content-tooling` | Compile, validate, package and version content | Runtime campaign mutation |

## 4. Allowed dependency direction

The package graph is intentionally inward-facing. A package may depend only on packages below it in the graph or on platform-neutral standard libraries. Frameworks and browser/server APIs stay in application and adapter layers.

```mermaid
flowchart TD
  WEB["apps/web"]
  AUTH["apps/authority-server"]
  TOOL["apps/content-tooling"]

  UIM["packages/ui-model"]
  PROTO["packages/protocol"]
  AI["packages/ai-contract"]
  PERSIST["packages/persistence"]
  SIM["packages/simulation"]
  RULES["packages/rules"]
  CONTENT["packages/content-schema"]
  DOMAIN["packages/domain"]

  SAVE["workers/save-worker"]
  SIMW["workers/simulation-worker"]
  SEARCH["workers/search-worker"]

  WEB --> UIM
  WEB --> PROTO
  WEB --> SIM
  WEB --> PERSIST
  WEB --> DOMAIN

  AUTH --> PROTO
  AUTH --> AI
  AUTH --> SIM
  AUTH --> PERSIST
  AUTH --> DOMAIN

  TOOL --> CONTENT
  TOOL --> DOMAIN

  UIM --> DOMAIN
  PROTO --> DOMAIN
  AI --> CONTENT
  AI --> DOMAIN
  PERSIST --> DOMAIN
  SIM --> RULES
  SIM --> DOMAIN
  SIM --> CONTENT
  RULES --> DOMAIN
  CONTENT --> DOMAIN

  SAVE --> PERSIST
  SAVE --> DOMAIN
  SIMW --> SIM
  SEARCH --> CONTENT
  SEARCH --> DOMAIN
```

The arrows indicate permitted compile-time dependencies, not that every runtime process must load every target. Adapter implementations may import platform APIs; core packages must not import those adapters.

### 4.1 Explicitly forbidden dependencies

- `domain → rules`, `domain → simulation`, `domain → persistence`, `domain → ai-contract`, `domain → protocol`, or `domain → UI/framework`.
- `rules → simulation`, `rules → AI`, `rules → persistence`, `rules → UI`, or provider SDKs.
- `simulation → AI provider/gateway` or `simulation → IndexedDB/browser APIs`.
- `ai-contract → simulation mutation functions` or `ai-contract → persistence write APIs`.
- `ui-model → UI framework`, `ui-model → storage adapters`, or `ui-model → AI provider`.
- Any core package importing from `apps/*` or `workers/*`.
- Content packs importing executable code or dynamically registering arbitrary JavaScript effect handlers.
- A second independent implementation of rules in the client, server, AI prompt, or transport layer.

If a dependency appears to require a cycle, introduce a narrow platform-neutral interface at the lower layer and implement it in the outer adapter.

## 5. Runtime topology and flows

### 5.1 Offline solo command path

```mermaid
sequenceDiagram
  participant Player
  participant UI as Web UI / Session Adapter
  participant Sim as Simulation + Rules
  participant Save as Save Worker
  participant DB as IndexedDB
  participant AI as Optional AI Director

  Player->>UI: Player intent
  UI->>Sim: Validated command envelope
  Sim->>Sim: Authorize, check sequence, resolve deterministically
  Sim->>Save: Complete ordered event batch + receipt
  Save->>DB: Atomic IndexedDB transaction
  DB-->>Save: Transaction complete
  Save-->>Sim: Durable commit acknowledgement
  Sim-->>UI: Canonical event batch / safe projection update
  UI-->>Player: Confirm committed action
  Sim-->>AI: Optional post-commit narration request
  AI-->>UI: Validated narrative proposal
  UI-->>Player: Render narration if still current
```

Rules resolution does not wait for the AI. A durable success acknowledgement occurs only after the persistence transaction completes. If persistence fails, the action is not presented as committed.

### 5.2 AI proposal path

```mermaid
flowchart TD
  INPUT["Player language / scene trigger"]
  CONTEXT["Context Builder: bounded, authorized, versioned"]
  GATEWAY["AI Gateway / provider adapter"]
  OUTPUT["Untrusted model output"]
  SCHEMA["Strict proposal schema validation"]
  FRESH["Campaign, scene, sequence, ID and visibility checks"]
  REVIEW["Presentation-only render or authorized acceptance"]
  COMMAND["Translate accepted proposal to ordinary command"]
  ENGINE["Simulation + deterministic rules"]
  EVENTS["Canonical event batch"]
  LEDGER["Persistence commit"]
  NARRATE["Post-commit narration"]

  INPUT --> CONTEXT --> GATEWAY --> OUTPUT --> SCHEMA --> FRESH
  FRESH --> REVIEW
  REVIEW -->|Mechanical proposal accepted| COMMAND --> ENGINE --> EVENTS --> LEDGER
  LEDGER --> NARRATE
  REVIEW -->|Narrative only| NARRATE
```

The model has read-only context and proposal tools only. It has no direct write path to simulation state, ledger, or persistence. Mechanical proposals become ordinary commands with an accountable issuer and pass the same authorization and rules checks as player-originated commands.

### 5.3 Multiplayer command path

In co-op, clients submit intents to the current session authority. The authority authenticates and authorizes the issuer, checks branch sequence and authority epoch, runs the same deterministic simulation pipeline, commits the event batch, then broadcasts audience-specific patches. Transport delivery is not a commit. Clients detect sequence gaps and request resynchronization.

A host migration or authority transfer increments the authority epoch. Writes from an old epoch are rejected. The local/offline authority path uses the same command and event contracts; online transport is an adapter, not a separate rules implementation.

### 5.4 Load and recovery path

The web app requests campaign opening through the persistence interface. The Save Worker opens IndexedDB, applies registered migrations, selects a valid snapshot, verifies the ledger tail, replays events using compatible rules/domain reducers, and returns reconstructed state plus a recovery status. The UI receives an audience-appropriate projection only after verification.

Search indexes and AI memory summaries are rebuilt from canonical events and metadata. They never override recovered canonical state.

## 6. Canonical data flow and authority

| Artifact | Produced by | Validated/consumed by | Canonical? |
|---|---|---|---|
| Player intent | UI | Session adapter, simulation | No |
| Command envelope | Client/session adapter | Authority and simulation | Request only |
| AI proposal | AI provider | AI contract validator and authority | No |
| Accepted command | Authorized issuer/adapter | Simulation | Request only |
| Domain event batch | Deterministic simulation/rules | Reducer, persistence | Yes, after durable commit |
| Canonical state | Pure reducer over snapshot + events | Simulation/authority | Yes, at committed sequence |
| Snapshot | Save Worker from verified state | Replay/recovery | Checkpoint only |
| UI projection/patch | Projection layer/authority | Client UI | No; derived and audience-filtered |
| AI memory summary | Memory/search pipeline | Context builder | No; derived with provenance |
| Network packet | Protocol/transport | Receiving adapter/authority | No; delivery envelope only |

No UI projection, model response, local optimistic update, transport message, or narrative summary can become canonical merely by being displayed or received.

## 7. Cross-cutting contracts

### 7.1 Runtime validation

Validate every untrusted boundary:
- player/client commands and session messages;
- AI proposals and tool-call payloads;
- imported campaign archives and content packs;
- persisted data when loaded or migrated;
- network messages, snapshots, patches, and resync payloads.

Use strict versioned schemas and reject unknown fields/variants, malformed IDs, invalid numeric values, oversized/deep payloads, unsupported references, and unauthorized visibility. TypeScript types alone are not runtime validation.

### 7.2 Versioning

Pin and record:
- domain/event schema version;
- command/protocol version;
- ruleset version;
- exact content-pack versions and hashes;
- persistence database and archive format versions;
- AI proposal schema and prompt/policy version.

A campaign must not silently load under incompatible rules or content. Migrations are explicit, deterministic, and tested.

### 7.3 Content pipeline

Content tooling validates source data against content schemas, resolves references, parses dice expressions, verifies effect handler IDs against a fixed allowlist, and emits a versioned manifest with hashes. Runtime loads data, not executable scripts. Campaigns pin exact content versions.

### 7.4 Workers and thread ownership

- Main/UI thread: rendering, accessibility, user interaction, small view-model updates.
- Save Worker: IndexedDB, serialization, replay, snapshots, archive, import/export.
- Simulation Worker: expensive previews or simulation work that can safely run off-thread; it is not an independent canonical writer.
- Search Worker: indexing and retrieval of rebuildable campaign/content data.

Worker messages are versioned, bounded, schema-validated, and correlated by request IDs. No worker boundary grants additional game authority.

## 8. Failure containment

| Failure | Containment boundary | Required behavior |
|---|---|---|
| AI provider timeout/failure | AI gateway | Committed rules action remains committed; fallback narration/NPC behavior |
| Invalid or stale AI proposal | AI contract/authority | Reject, log safe reason, refresh context if appropriate |
| Invalid player command | Simulation | Typed rejection; no partial resource/action consumption |
| IndexedDB transaction abort | Persistence adapter | No partial commit; do not acknowledge success |
| Corrupt snapshot/event tail | Save Worker/replay | Recover from prior verified point or stop with explicit status |
| Network disconnect | Transport/session adapter | Local solo continues; co-op follows reconnect/resync policy |
| Client sequence gap | Protocol/client adapter | Stop applying out-of-order patches and request resync |
| Missing content/rules version | Content/replay boundary | Fail closed; do not substitute current content silently |
| Search/memory index failure | Search worker | Rebuild or disable retrieval; canonical campaign remains available |
| Worker termination | Worker client adapter | Resolve uncertain commits by receipt/head; retry idempotently |

## 9. Security and trust boundaries

1. Browser clients are untrusted in multiplayer; the session authority validates all commands.
2. AI output is untrusted even after schema validation; the authority and rules engine re-check all mechanics.
3. Imported content and archives are untrusted data; enforce size/depth/schema limits and never execute imported code.
4. Hidden state is filtered by the authority before producing client projections or AI context.
5. Provider credentials remain server-side in the AI gateway; they do not enter browser bundles, prompts stored in campaign files, or event payloads.
6. Local solo mode trusts the local application instance as authority but still validates persisted/imported data. Hash chains detect corruption, not malicious edits by a user controlling the device.
7. Content and rules licensing/attribution are release constraints; the architecture does not grant rights to reproduce proprietary source material.

## 10. Architecture decisions and open items

### Decisions established by founding specification and current project baseline

- Browser-first, offline-first application.
- TypeScript and SolidJS/Vite UI target.
- Dependency-free domain package.
- Deterministic rules engine as sole mechanical authority.
- AI as proposal-only, untrusted planner/narrator.
- Append-only event ledger, snapshots, IndexedDB, and dedicated Save Worker.
- Optional multiplayer transport and authority service.
- Named zones rather than coordinate-grid tactical positioning.
- Flexible campaign/world/adventure structure, shared entity identity, branded IDs (project-owner choices already recorded in the domain model).

### Decisions still requiring owner approval or implementation design

- Exact package manager, workspace tooling, package names and versioning strategy.
- Whether the local simulation authority runs in the web app process, a dedicated worker, or a combination; preserve one canonical writer regardless.
- Exact API/interface shapes between simulation and persistence adapters.
- Browser-hosted versus server-hosted authority launch scope and migration protocol.
- Exact projection patch model and audience visibility policy.
- Runtime schema library selection and generated type workflow.
- Worker failure/restart lifecycle and supported browser/device matrix.
- Exact build, test, deployment, observability, and release topology.

These choices must be resolved before the corresponding implementation work. They do not permit weakening the invariants above.

## 11. Implementation sequencing and dependency-aware gates

This map does not authorize implementation. When separately approved, the dependency order should be:

1. **Contract stabilization:** owner review of domain, command/event, persistence, AI, and dependency contracts.
2. **Runtime validation foundation:** strict schemas for domain boundaries, commands/events, content, persistence records, and AI proposals.
3. **Deterministic core:** domain reducers and rules package, followed by simulation command pipeline and golden deterministic tests.
4. **Persistence:** IndexedDB adapter and Save Worker, atomic commit, replay, snapshots, migration and recovery tests.
5. **Offline web shell:** UI/session adapter, projections, local campaign lifecycle, accessibility and offline verification.
6. **AI Director:** gateway/context builder/proposal validation/narration and deterministic fallback; AI remains optional.
7. **Optional multiplayer:** protocol, authentication, session authority, sync/resync, authority epochs, reconnect and host migration.
8. **Production hardening:** content tooling, performance, security, backup/restore, telemetry, licensing and release gates.

Each gate depends on verified lower-layer contracts and tests. A package existing or compiling does not establish behavioral correctness.

## 12. Acceptance criteria

The dependency map is ready to guide implementation when:

1. Every package has one documented owner/responsibility and explicit public interface.
2. Static dependency checks enforce the allowed graph and reject forbidden imports/cycles.
3. Domain and rules packages can be imported in a non-browser test/runtime without UI, storage, network, or AI dependencies.
4. Identical state, ruleset, content versions, RNG state, and command sequence produce identical event batches.
5. No AI tool or proposal path can mutate canonical state without ordinary command translation and deterministic validation.
6. Accepted event batches and command receipts commit atomically through the persistence adapter.
7. Reconstructed state hashes match golden fixtures after snapshot-plus-ledger replay.
8. Offline local campaign operation does not require a network or AI provider.
9. Multiplayer clients cannot commit canonical events directly and stale authority epochs/sequences are rejected.
10. Audience-specific projections and AI contexts do not disclose hidden state.
11. Content packs and imported archives are validated data, never executable code.
12. Worker failure, provider failure, storage failure, and network failure remain contained to their respective boundaries.

## 13. Source traceability

Primary source: **AI_Directed_RPG_Implementation_Specification.pdf**:
- Section 0.1–0.3, pages 3–4: stack, monorepo boundaries, dependency direction, runtime topology.
- Section A, pages 5–9: AI proposal-only boundary, deterministic rules authority, command/event flow, context, memory, and latency isolation.
- Section F, pages 22–27: authority, protocol, ledger, IndexedDB, and worker responsibilities.
- Section G, pages 28–32: TypeScript schemas, strict runtime validation, and content compilation.
- Section H–I, pages 33–38: failure containment, operational budgets, implementation phases, and acceptance gates.
- Section L, pages 40–42: production implementation details and release acceptance.

Project contracts consolidated:
- `docs/architecture/domain/DOMAIN_MODEL.md`
- `docs/architecture/domain/COMMAND_EVENT_CATALOGUE.md`
- `docs/architecture/domain/OFFLINE_PERSISTENCE_RECOVERY.md`
- `docs/architecture/AI_DIRECTOR_CONTRACT.md`

The map describes intended architecture and contract boundaries. It does not assert that the target monorepo layout, applications, packages, workers, or tests have been implemented.

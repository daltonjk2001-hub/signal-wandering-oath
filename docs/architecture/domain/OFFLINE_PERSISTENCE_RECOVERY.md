# Phase 0 — Offline Persistence and Recovery Contract

**Document ID:** RPG-PERSISTENCE-001  
**Version:** 0.1.0  
**Status:** Defined design draft — owner review and runtime implementation pending  
**Scope:** Local-first campaign durability, IndexedDB layout, commit acknowledgement, snapshots, replay, crash recovery, backup/import, migrations, quota handling, and offline operating behavior. This document defines contracts; it does not implement storage code.

## 1. Purpose and governing decisions

The application is offline-first. A player must be able to open the application, load an existing locally stored campaign, play supported solo gameplay, and save/recover that campaign without a network provider.

The founding implementation specification establishes these non-negotiable rules:

1. IndexedDB is the browser-local persistence layer for campaign metadata, the append-only event ledger, periodic snapshots, and cached content.
2. The ledger is the durable historical record. Canonical state is reconstructed from a valid snapshot plus the ordered event tail.
3. A snapshot is a replay checkpoint/cache, not a replacement for ledger history.
4. A save is acknowledged only after its IndexedDB transaction completes. Critical commits request strict durability where supported; durability hints are not a universal physical-flush guarantee.
5. Rewind creates a new branch. Historical ledger entries are never overwritten in place.
6. Serialization, replay, snapshot creation, archive, import, and export belong in a dedicated save worker; the UI thread must not serialize or replay an entire campaign.
7. Network and AI services are optional to local campaign play. AI narration may be unavailable offline; this must not prevent supported rules actions or local save access.

The detailed IndexedDB schema, cadence, and worker protocol below adopt and refine the founding specification's recommendations. Where this document defines additional policy not fixed by that source, it is marked as a project contract proposal requiring owner review.

## 2. Persistence authority and data classification

### 2.1 Sources of truth

| Data | Authority | Persistence behavior |
|---|---|---|
| Campaign configuration and metadata | Canonical campaign record plus committed config events | Persist locally; configuration changes that affect play are versioned and auditable |
| Branch graph and branch heads | Canonical branch records plus branch events | Persist; source branches remain immutable |
| Commands and command receipts | Authority/command processor | Persist receipt and resulting event batch atomically |
| Domain events | Append-only ledger | Persist in sequence; never update or delete as ordinary gameplay behavior |
| Canonical campaign state | Projection of snapshot plus ledger tail | Snapshot may cache it; ledger remains historical truth |
| RNG state | Canonical simulation state/checkpoint | Persist in snapshots and required event/command context so replay and fork behavior remain deterministic |
| Content packs and versions | Validated immutable content registry | Cache locally; retain exact versions needed by supported campaigns |
| Narrative summaries, search indexes, UI projections | Derived data | Rebuildable; never override ledger facts |
| Pending network outbox messages | Transport subsystem | Persist retry state where co-op is enabled; never treat delivery as a second game-state commit |
| Player presentation preferences | Player-local settings | Persist separately from shared mechanical campaign configuration |

AI memory summaries, narrative caches, thumbnails, search indexes, and other regenerable material MUST NOT be treated as canonical game state. If a summary conflicts with the event ledger, the ledger wins and the summary is discarded or regenerated.

### 2.2 Offline capability boundary

Offline operation MUST support, subject to the campaign's installed content and implemented rules:

- application shell loading after it has been installed/cached;
- listing and opening locally available campaigns;
- loading a campaign's current branch from local storage;
- supported character, inventory, resource, scene, and encounter interactions;
- deterministic rules resolution by the local authority;
- committing events and receipts to local IndexedDB;
- saving, closing, reopening, replaying, and branching a local campaign;
- viewing locally available content and campaign history.

Offline operation does NOT imply that every AI feature works without a model. Remote AI narration, remote account sync, invite signaling, hosted authority, and other network services may be unavailable. Their failure MUST NOT corrupt or block a locally resolvable rules transaction. The UI must label unavailable services and must not present missing narration as a failed game action.

A campaign that depends on content not present locally may be opened only if the application can safely identify the missing dependency. It must not silently substitute another content or rules version.

## 3. Storage engine and ownership

### 3.1 Storage technology

Use IndexedDB for structured local persistence. Open, migrate, write, replay, snapshot, archive, export, and import operations are owned by a dedicated Save Worker.

The domain package remains independent of IndexedDB, browser APIs, UI, network, and AI. The persistence package owns storage interfaces, serialization contracts, schema versions, migrations, and repository adapters. The Save Worker implements those interfaces against IndexedDB.

No IndexedDB transaction may remain open while waiting for:
- an AI/model request;
- a network/socket request;
- compression or expensive serialization;
- unrelated asynchronous work.

Prepare and validate write batches before opening the transaction. Queue the required IndexedDB requests during the transaction's active window.

### 3.2 Proposed object stores

The initial store layout follows the founding specification. Exact key paths and compound-index syntax are implementation details to be finalized alongside the first IndexedDB schema migration.

| Store | Logical key | Required lookup dimensions | Purpose |
|---|---|---|---|
| `campaigns` | `campaignId` | `updatedAt` | Campaign metadata and configuration |
| `branches` | `campaignId + branchId` | `parentBranchId` | Branch graph, fork point, head sequence, archive status |
| `ledger` | `campaignId + branchId + seq` | `commandId`, `eventType` | Immutable command/event/config/branch/migration ledger entries |
| `snapshots` | `campaignId + branchId + atSeq` | `stateHash` | Replay checkpoints |
| `contentPacks` | `packId + version` | `version` | Validated immutable game content |
| `memoryIndex` | `memoryId` | `campaignId`, `visibility` | Rebuildable searchable memory metadata |
| `outbox` | `messageId` | `sessionId`, `status` | Pending network messages and retry state |
| `receipts` | `commandId` within campaign scope | `campaignId`, `seq` | Idempotency and command-result cache |

The physical key format MUST prevent collisions between campaigns and branches. Compound keys or equivalent namespaced keys are acceptable.

### 3.3 Ledger entry requirements

Each persisted ledger entry carries, at minimum:

- entry ID, campaign ID, branch ID, and branch-local sequence;
- authority epoch;
- entry kind (command, event, snapshot, branch, config, or migration);
- ledger schema version;
- ruleset version and exact content-pack versions;
- optional command ID, actor ID, and event type;
- typed payload;
- previous-entry hash and current-entry hash;
- creation timestamp for audit/display only.

Timestamps MUST NOT be used as simulation inputs, event ordering, turn ordering, duration clocks, or RNG inputs. Branch-local sequence and authority epoch determine canonical order.

The hash chain is computed over a canonical serialization of the entry excluding its own hash. It detects accidental corruption and incomplete transfer. It does not prove that a malicious local authority did not rewrite its own database unless checkpoints are independently witnessed or signed.

### 3.4 Snapshot requirements

A snapshot contains:

- campaign ID and branch ID;
- sequence represented by the snapshot;
- state schema version;
- ruleset version;
- exact content-pack versions;
- canonical state;
- deterministic RNG state;
- state hash;
- creation timestamp for audit/display only.

Snapshots MUST be immutable once committed. A newer snapshot does not authorize deletion of the ledger tail or the prior known-good snapshot.

## 4. Commit and acknowledgement contract

### 4.1 Atomic command commit

For an accepted state-changing command, the persistence layer MUST commit the following as one atomic IndexedDB transaction:

1. the complete ordered event batch emitted by the deterministic engine;
2. the command receipt/idempotency record;
3. the updated branch head and related sequence metadata;
4. any required canonical campaign/branch metadata changes that are part of the same transaction.

A failed or aborted transaction MUST leave none of those writes visible as a partial commit.

A rejected command MUST NOT write mechanical domain events, spend resources, or advance the branch head. A separate operational diagnostic may record the rejection, but it is not a canonical game-state event.

### 4.2 Acknowledgement semantics

- The authority may report a command as pending while persistence is in progress.
- It may report durable acceptance only after the IndexedDB transaction's `complete` event.
- A transaction error or abort returns a typed persistence failure; the UI must not narrate the requested action as committed.
- If the worker or tab terminates before acknowledgement, the client treats the outcome as unknown and queries the receipt/branch head on recovery. It MUST NOT blindly submit a new command with a new idempotency key.
- Strict durability is requested for critical commits where the browser supports it. The application must describe the acknowledgement accurately: transaction completion is the application durability boundary, not a guarantee against every possible hardware, browser, profile, or device failure.

### 4.3 Idempotency and retry

The command ID/idempotency key is stable across retries. The same command submitted again returns the original receipt and event range. It MUST NOT be re-executed.

If the receipt is absent but the branch head advanced, recovery inspects the ledger and validates sequence/hash continuity before deciding whether the command committed. It must not infer success from a UI pending flag.

### 4.4 Batch and concurrency control

Each append request includes the expected branch head sequence and authority epoch. The transaction verifies both before appending. If either is stale, the batch is rejected without writes and the caller must reload/reconcile.

There is one canonical writer per campaign branch at a time. In solo mode this is the local authority. In browser-hosted co-op it is the host authority. In server-authoritative co-op it is the server. Independent peers MUST NOT commit the same authoritative stream.

## 5. Snapshot cadence, replay, and state verification

### 5.1 Snapshot cadence

Create a snapshot every 250 committed domain events or when serialized canonical state exceeds a configured threshold (1 MB is the founding specification's example), whichever occurs first. Treat both values as initial tuning parameters, not immutable product requirements.

Keep at least one prior valid snapshot per branch until an explicitly approved retention/compaction policy runs. A snapshot is a checkpoint/cache; it never replaces the ledger as historical truth.

### 5.2 Replay algorithm

To reconstruct a branch at a target sequence:

1. Resolve the target branch and ensure the requested sequence is within its valid history.
2. Select the newest valid snapshot at or before the target sequence. If none exists, start from the branch's defined genesis state and replay all required history.
3. Validate snapshot schema version, ruleset version, content-pack versions, and state hash.
4. Resolve immutable parent-branch history through the fork point, if the branch storage model uses shared history references.
5. Load the remaining event tail in exact sequence order.
6. Validate each entry's schema, branch/epoch/sequence continuity, previous hash, and entry hash.
7. Apply events through pure, exhaustive event reducers using the exact compatible ruleset semantics.
8. Recompute state hashes at checkpoint boundaries and compare them with stored hashes.
9. Return canonical state, branch head/target sequence, RNG state, and a structured recovery report.

A sequence gap, invalid hash, unknown event type, missing required content version, or unsupported migration MUST stop replay at the last verified point. Never apply a best-effort partial tail and present it as the current campaign state.

### 5.3 Deterministic compatibility

Every snapshot and ledger entry records schema, ruleset, and content versions needed to interpret it. Deterministic replay across engine versions is supported only when the original versioned rules implementation remains available or an explicit migration transforms the history/state to a new version.

The application MUST NOT replay historical events using whatever rules happen to be current without first establishing compatibility. Missing historical rules/content is a recoverable compatibility block, not permission to guess.

## 6. Startup and crash recovery

### 6.1 Campaign open sequence

On opening a local campaign, the Save Worker:

1. opens the database and checks the database schema version;
2. performs only registered, deterministic database migrations;
3. loads campaign metadata and the selected branch record;
4. validates branch head metadata and locates the newest usable snapshot;
5. validates the snapshot and replays the event tail;
6. verifies hashes, versions, sequence continuity, and RNG checkpoint state;
7. checks for incomplete/stale worker operations or unacknowledged command outcomes using receipts and branch head;
8. returns the reconstructed state plus a recovery status to the application.

The UI remains in a loading/recovery state until the canonical state has passed verification. It must not display a stale in-memory projection as if it were the recovered current state.

### 6.2 Crash points and required behavior

| Failure point | Required recovery behavior |
|---|---|
| Before transaction starts | No commit occurred; retry the same command ID after state is revalidated |
| During transaction, transaction aborts | Atomic rollback; no partial ledger/receipt/head update; return persistence error |
| Transaction completes, acknowledgement is lost | On reopen, find the receipt and committed event range; return the original result without re-execution |
| Worker/tab closes during snapshot creation | Keep prior snapshot and ledger; discard incomplete/uncommitted snapshot work |
| Snapshot exists but is corrupt | Reject snapshot, try an earlier verified snapshot and replay forward |
| Event tail has a gap or hash mismatch | Stop at last verified sequence; offer recovery/export diagnostics; do not claim the head is valid |
| Browser is offline | Continue local operations that require only installed app/content and local authority |
| Browser storage is unavailable or cleared | Explain that local data cannot be recovered from that browser profile; offer import from a prior export if available |
| Quota exceeded | Preserve last valid committed history; stop non-critical writes and follow quota procedure |
| Rules/content version is unavailable | Mark campaign blocked for exact replay until the compatible package or approved migration is available |

### 6.3 Recovery levels

The application should distinguish these statuses rather than flattening all failures into “save failed”:

- **HEALTHY:** current branch head reconstructed and verified.
- **RECOVERED_FROM_PRIOR_SNAPSHOT:** latest snapshot unusable; an earlier valid checkpoint plus ledger tail recovered the head.
- **RECOVERED_TO_LAST_VERIFIED_SEQUENCE:** some later history is corrupt/missing; only an earlier sequence is verified.
- **MIGRATION_REQUIRED:** a supported migration exists but has not yet been applied or completed.
- **COMPATIBILITY_BLOCKED:** required rules/content/schema version is unavailable or unsupported.
- **STORAGE_UNAVAILABLE:** IndexedDB cannot be opened or written.
- **IMPORT_REQUIRED:** local campaign data is absent; user may restore from an export.
- **RECOVERY_FAILED:** no trustworthy state can be reconstructed.

The UI must identify the affected campaign/branch and last verified sequence where available. It must not silently discard corrupt data or overwrite the original campaign during recovery.

## 7. Rewind, branching, and history retention

Rewind is a fork operation:

1. select a source branch and target sequence;
2. reconstruct and verify the source state at that sequence;
3. create a new branch with parent branch ID and fork sequence;
4. reference immutable parent history through the fork point where storage layout permits;
5. initialize a new deterministic RNG branch stream from the saved RNG state at the fork point;
6. append future events under the new branch ID;
7. keep the source branch intact and selectable.

No ordinary rewind, undo, or branch switch may edit/delete source events. Multiplayer branch changes require the campaign's configured authority and permissions.

Archiving old narrative/log presentation data is permitted only when that data is explicitly classified as rebuildable or non-canonical. Ledger entries, required content versions, branch ancestry, and the last valid recovery checkpoints MUST NOT be pruned by a generic log-retention task.

Compaction or deletion of historical ledger data is out of scope for this baseline and requires a separate retention policy, export/backup safeguards, and explicit owner approval.

## 8. Export, backup, and import

### 8.1 Export

The application MUST provide a downloadable campaign bundle so users can protect against browser storage eviction, profile clearing, device loss, or quota exhaustion.

A bundle includes, as applicable:

- format/version manifest;
- campaign metadata and configuration;
- branch graph and selected branch;
- immutable ledger history required by the exported branch(es);
- one or more snapshots, including the last verified snapshot;
- exact ruleset and content-pack version references, plus distributable content needed for restoration where licensing permits;
- RNG checkpoint state;
- hashes and integrity metadata;
- export metadata that is not used as a simulation input.

Export runs in the Save Worker. A successful export is reported only after the bundle is fully assembled and integrity-checked. The application should explain that a downloaded backup is separate from the browser's local copy and should be stored somewhere safe.

### 8.2 Import

Import MUST be treated as untrusted input:

1. enforce file size and decompression limits before allocating unbounded memory;
2. parse and validate the bundle manifest and supported format version;
3. validate schemas, IDs, campaign/branch relationships, sequence ordering, hash chain, snapshots, and version references;
4. reject path traversal, executable payloads, unsafe content, duplicate identity collisions, and unsupported formats;
5. validate content packs as data against the approved content schemas; imported content is never executable code;
6. determine whether required rules/content versions are locally available or safely included;
7. import transactionally into a new campaign identity by default, unless an explicit safe replace/restore workflow is designed and approved;
8. verify the restored branch by replay/hash comparison before declaring import complete.

A failed import must not partially replace or damage an existing campaign. The source bundle remains unchanged.

### 8.3 Backup policy

The application may remind users to export backups periodically, particularly before major updates, migration, device changes, or storage cleanup. The browser's persistent-storage request is best effort and does not replace user-controlled exports.

## 9. Quota, eviction, and storage pressure

On campaign creation, request persistent browser storage where supported and clearly explain that this is a request, not an absolute guarantee against user clearing or device failure.

On quota exhaustion or storage pressure, follow this order:

1. stop non-critical caches, temporary files, and rebuildable indexes;
2. pause optional narrative/media caching and other regenerable writes;
3. archive or regenerate presentation logs only where their non-canonical status is established;
4. notify the user and offer campaign export;
5. offer user-controlled deletion/archival of other campaigns only after export guidance and clear confirmation;
6. resume writes only after available capacity is confirmed.

The application MUST NOT automatically delete the last valid snapshot, the only ledger tail needed to reach the current head, branch ancestry, or the last recoverable campaign copy. If a critical commit cannot be persisted, the action is not acknowledged as committed. Keep the pending action visible and offer a safe retry after storage recovery.

## 10. Database and data migrations

Database schema migrations are versioned, ordered, deterministic, and idempotent. Each migration declares source version, target version, preconditions, transformation, postconditions, and rollback/recovery behavior where feasible.

Migration requirements:

- Never silently drop unknown stores, fields, event variants, or content.
- Never reinterpret old event payloads using new rules without an explicit versioned migration.
- Preserve source data until the migrated representation has been validated and committed.
- Use an atomic IndexedDB version upgrade for store/index changes where possible.
- For large data transformations, use a staged migration with a durable migration marker and resumable batches; do not leave the campaign appearing healthy while migration is incomplete.
- Keep the original backup/export usable if migration fails.
- Validate the migrated campaign by replay and state-hash checks before enabling writes.
- Record migration provenance/version in the ledger or an appropriate migration record.

Unsupported migration paths must fail closed with a clear compatibility status. They must never trigger a lossy “best effort” conversion.

## 11. Save Worker interface contract

The worker owns all IndexedDB access and expensive persistence operations. The following message set is the initial conceptual contract; exact TypeScript schemas are implementation work.

### Requests

| Request | Required fields | Purpose |
|---|---|---|
| `OPEN_CAMPAIGN` | `campaignId` | Open database, recover and verify selected campaign |
| `APPEND_BATCH` | `batchId, campaignId, branchId, expectedHeadSeq, entries, durability` | Atomically append entries, receipt, and head metadata |
| `LOAD_SNAPSHOT_AND_TAIL` | `campaignId, branchId, targetSeq?` | Reconstruct a branch at its head or a historical sequence |
| `CREATE_SNAPSHOT` | `campaignId, branchId, atSeq` | Build and commit a verified checkpoint |
| `ARCHIVE_LOG` | `campaignId, beforeSeq` | Archive explicitly non-canonical presentation history |
| `EXPORT_CAMPAIGN` | `campaignId, branchId` | Produce an integrity-checked campaign bundle |
| `IMPORT_CAMPAIGN` | `bundle` | Validate and transactionally restore a campaign |

### Responses

| Response | Required fields | Meaning |
|---|---|---|
| `READY` | `dbVersion` | Database open and migrations complete |
| `COMMIT_ACK` | `batchId, newHeadSeq, committedAt` | Transaction completed; batch is durable at the application boundary |
| `LOAD_RESULT` | `snapshot, events, headSeq` plus recovery status | Verified reconstruction result |
| `SNAPSHOT_ACK` | `atSeq, stateHash` | Snapshot transaction completed |
| `ERROR` | `requestType, code, recoverable, message` | Typed operation failure |

Worker requests MUST be schema-validated and bounded. Responses must be correlated to request/batch IDs. Worker termination, timeout, or message loss must not be interpreted as proof that a transaction did or did not commit; callers resolve uncertainty through the receipt and branch head.

## 12. Security, privacy, and integrity

- Treat imported bundles, cached content, and worker messages as untrusted at their boundaries.
- Validate schema versions, payload sizes, nesting depth, string lengths, enum values, IDs, and cross-record references.
- Never execute imported campaign or content data as JavaScript.
- Keep provider credentials and invite secrets out of campaign exports and canonical events.
- Do not put hidden NPC plans, private notes, or unrevealed memory into player-facing export/projection bundles unless the export is explicitly an authorized full-campaign backup.
- Hash chains detect accidental corruption and transfer truncation, not malicious rewriting by a user controlling the local browser profile.
- Do not log full campaign payloads, private narration, invite credentials, or secrets as routine diagnostics.

## 13. Observability and operational budgets

Record separate measurements for serialization, worker queue wait, IndexedDB transaction duration, replay duration, snapshot creation, export/import, and UI patch application. Correlate operations with campaign ID (pseudonymized where appropriate), branch ID, command ID, event sequence, authority epoch, and worker request ID.

Initial engineering targets from the founding specification:

- ordinary small-batch Save Worker acknowledgement: measured p95 target under 100 ms on representative target devices;
- full snapshot serialization: 100% in the worker;
- no full-campaign serialization or replay on the main thread;
- no save/replay task causing a main-thread long task over 50 ms;
- measure IndexedDB commit p95/p99, worker queue depth, payload size, replay duration, and storage usage.

These are targets to test, not universal browser guarantees.

## 14. Acceptance criteria

The persistence contract is ready for implementation only when the owner approves the design and the following are testable:

1. A supported solo campaign can be created, played, closed, reopened, and recovered with no network.
2. An accepted command's event batch, receipt, and branch-head update commit atomically.
3. No durable-success acknowledgement occurs before transaction completion.
4. Repeated submission of one command ID yields one committed event batch.
5. Crash/worker termination before and after transaction completion resolves correctly through receipt and head inspection.
6. Snapshot replay produces the same canonical state hash as deterministic full replay from genesis for golden fixtures.
7. Corrupt snapshots fall back to a prior valid checkpoint; corrupt/gapped tails stop at the last verified sequence.
8. Unsupported schema, ruleset, or content versions fail closed with a clear recovery status.
9. Rewind creates a branch and preserves the original branch's events and head.
10. Export/import round-trips campaign state, branch ancestry, event history, RNG state, and hashes.
11. Quota exhaustion never deletes the last valid recoverable campaign state and never acknowledges an uncommitted action.
12. Database migrations are repeatable, validated, and recoverable.
13. Save/replay/import work runs off the UI thread and meets measured performance budgets on representative devices.
14. Offline AI/network unavailability does not block local deterministic rules or local persistence.

## 15. Explicitly deferred decisions

The following are not silently decided by this contract:

- exact IndexedDB database name, version numbering, key encoding, and compound-index declarations;
- exact campaign bundle container/compression format and encryption-at-rest policy;
- backup reminder frequency and optional cloud backup provider;
- retention/compaction policy for old ledger history;
- whether and how multiple browser profiles/devices synchronize local campaigns;
- server-side backup/restore and multiplayer host-transfer protocol;
- exact supported ruleset/content-version retention window;
- user-facing repair tooling for partially corrupt bundles;
- product-specific storage quotas and supported browser/device matrix.

Each requires a separate decision or implementation contract before it can alter canonical persistence behavior.

## 16. Source basis and traceability

This contract is principally derived from the founding **AI-Directed Theater-of-the-Mind RPG — Principal Systems Design & Implementation Specification**, especially:

- Executive summary and non-negotiable decisions, page 3: IndexedDB ledger/snapshots, transaction-complete acknowledgement, append-only history, branch-based rewind.
- Section F.5–F.7, pages 24–27: ledger and snapshot fields, hash chain, 250-event / size-based snapshot cadence, replay procedure, branch forking, IndexedDB stores/atomic writes, Save Worker responsibilities and message protocol, quota recovery.
- Section F.7.4, page 27: persistent-storage request, export, graceful quota handling, and never automatically deleting the last valid snapshot/ledger tail.
- Section H.1–H.3 and I.1, pages 35–36: failure-mode responses, persistence test coverage, and crash-recovery acceptance gate.

The Project Execution Standard informs the evidence and acceptance discipline: no implementation or verification claim is made by defining this contract. Its repository/product-specific assumptions are not adopted here.

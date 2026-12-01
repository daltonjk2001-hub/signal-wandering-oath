# RPG-ENGINE-002 — Approved Architecture Decision Record

**Document ID:** RPG-ENGINE-002-ADR-001  
**Status:** APPROVED — decisions recorded; implementation not authorized  
**Decision date:** 2026-12-01  
**Repository:** `daltonjk2001-hub/signal-wandering-oath`  
**Decision-record branch:** `docs/rpg-engine-002-approved-decisions`

## Purpose

This record closes the four architecture decisions required before projection/reducer implementation. It records the owner's explicit approval and establishes the baseline for the next separately authorized task.

This is a documentation-only record. It does not authorize or perform projection, reducer, simulation, persistence, migration, test, or other implementation work.

## Approved decisions

### ADR-001 — Baseline

**Decision: current verified `main` head.**

- Baseline commit: `cc080a756cec0e676b0ef63fb390158fa68b92f1`
- Commit title: `Document authoritative engine integration contracts.`
- Parent: `9112070f69c074af2dfc7dac460e73d41d156f78`
- The previously referenced `826fe5c82bd4f12da06b317d3777e3cdb1734a93` could not be resolved as a commit in this repository (GitHub returned “No commit found for SHA”).
- Do not reset, rewrite, or otherwise alter `main` to match the unresolved reference. Treat it as a stale/unresolved baseline reference unless later evidence establishes otherwise.

All subsequent task planning must use the verified baseline above unless a new explicit baseline decision is recorded.

### ADR-002 — Reaction timeout and disconnect

**Decision: decline by default.**

If a reaction candidate times out or disconnects before making a valid decision, the system records that candidate as declined and continues the ordered reaction-window resolution. A timeout/disconnect decline does not consume the candidate's reaction. A late or stale response must not reopen or mutate a terminal candidate/window decision.

The applicable deadline and timeout policy are captured in the versioned reaction-window contract so replay uses the policy that governed the original window.

### ADR-003 — Maximum interrupt depth

**Decision: maximum interrupt depth is 8.**

The interrupt chain must not exceed depth 8. The limit may be changed only through an explicitly versioned rules profile; it is not a runtime or presentation preference. Attempts to exceed the configured limit terminate further nested interruption according to the versioned contract and must be represented deterministically in the event history.

### ADR-004 — Legacy migration

**Decision: fail closed.**

Migration must not invent or synthesize ambiguous gameplay state that cannot be derived unambiguously from legacy data. Preserve legacy history and provenance. If a save lacks information required to construct a valid canonical runtime state (including turn budgets, movement expenditure, condition lifecycle, reaction reservations, or RNG position), classify it as unsupported or requiring an explicit recovery path; do not silently produce a partially authoritative migrated save.

Any future migration must be versioned, deterministic, and validated before the migrated save is accepted as authoritative.

## Authorization and stop boundary

The owner approved these four decisions. This approval:

- authorizes recording these decisions in this documentation-only branch;
- confirms the baseline for planning the next task;
- does **not** authorize implementation;
- does **not** authorize changes to `main`;
- does **not** authorize projection/reducer, command executor, reaction coordinator, persistence, replay, migration, or test changes.

**Current implementation status: NOT STARTED.**

Before implementation begins, prepare the next task against baseline `cc080a756cec0e676b0ef63fb390158fa68b92f1`, complete the required repository/route audit under the Project Execution Standard, and obtain separate explicit implementation authorization. Implementation must occur on a dedicated task branch, not `main`.

## Approval record

Owner's approval received in conversation:

> baseline: current; reaction timeout: decline; interrupt depth: 8; legacy migration: fail-closed.

Recorded without expanding the approved choices beyond the semantics stated in the architecture contract.

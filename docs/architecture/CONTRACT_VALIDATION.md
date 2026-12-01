# Phase 0 — TypeScript Contract Validation

**Document ID:** RPG-CONTRACT-VALIDATION-001  
**Version:** 0.1.0  
**Status:** Tooling and initial contract tests added — execution evidence pending

## 1. Purpose

Establish the smallest repeatable TypeScript project setup that compiles the current domain contracts under strict checking and exercises representative contract fixtures.

## 2. Project configuration

- Node.js 20 or newer.
- TypeScript 5.9.3, pinned in `package.json`.
- `@types/node` 22.19.1, pinned in `package.json`.
- CommonJS output targeting ES2022 for the initial Node built-in test runner.
- Strict TypeScript checking, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- No runtime test framework dependency; tests use `node:test` and `node:assert/strict`.

Commands:

```sh
npm install
npm run typecheck
npm test
```

`npm test` compiles all included TypeScript and then runs the emitted tests with Node's built-in test runner.

## 3. Initial coverage

`tests/contracts/domain.contract.test.ts` provides:

- Compile-time branded-ID separation (`WorldId` is not assignable to `CampaignId`).
- Compile-time discriminated entity/profile pairing.
- Compile-time readonly record check.
- Representative shared entity/player-character fixture.
- Flexible campaign fixture with no active adventure.
- Command envelope fixture carrying branch sequence, authority epoch, issuer, and idempotency key.
- Domain event fixture carrying sequence, command provenance, and causal references.
- Branch fork fixture rooted in source history.
- Runtime assertions over the representative fixtures.

The `@ts-expect-error` checks intentionally fail the build if an invalid assignment unexpectedly becomes legal.

## 4. Coverage boundaries

These are compile-time contract checks and fixture-level tests, not complete runtime boundary validation.

Not yet covered or implemented:

- Runtime parsing/validation for commands, events, domain aggregates, AI proposals, content packs, or imported saves.
- The full closed `GameCommand` and `GameEvent` discriminated unions described in the command/event catalogue.
- Pure event reducers, deterministic rules execution, persistence adapters, IndexedDB transactions, replay, or migration behavior.
- End-to-end browser, worker, AI-provider, or multiplayer tests.
- Package dependency-boundary enforcement and generated lockfile reproducibility.

The current `CommandEnvelope.type` remains a string transport scaffold as documented in the command/event catalogue. This task does not silently claim the deferred catalogue implementation is complete.

## 5. Verification status

The configuration and tests have been added to the repository. They have not been executed in a checked-out Node environment in this task. Therefore:

- Configuration: **Added**
- Test cases: **Added**
- Strict compilation: **Not yet verified**
- Runtime test result: **Not yet verified**
- Owner approval: **Pending**

A passing CI or local run is required before marking the contracts verified.

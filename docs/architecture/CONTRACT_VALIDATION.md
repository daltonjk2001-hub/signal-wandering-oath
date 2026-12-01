# Phase 0 — TypeScript Contract Validation

**Document ID:** RPG-CONTRACT-VALIDATION-001  
**Version:** 0.3.0  
**Status:** Closed command/event contracts and runtime parsers implemented — verification pending

## 1. Purpose

Establish strict TypeScript contracts and repeatable runtime validation for the current domain model and the initial closed command/event catalogue.

## 2. Project configuration

- Node.js 20 or newer.
- TypeScript 5.9.3 and `@types/node` 22.19.1.
- CommonJS output targeting ES2022 for the Node built-in test runner.
- Strict TypeScript checking, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- Tests use `node:test` and `node:assert/strict`.

```sh
npm install
npm run typecheck
npm test
```

## 3. Existing domain contract coverage

`tests/contracts/domain.contract.test.ts` provides compile-time branded-ID separation, discriminated entity/profile pairing, readonly record checks, and representative campaign, command-envelope, event, and branch-fork fixtures.

## 4. Runtime validation

`packages/domain/src/runtime-validation.ts` provides strict parsers for the current domain records: `GameEntity`, `Campaign`, `World`, `Adventure`, `Location`, `Zone`, `Scene`, `Encounter`, `Branch`, the broad command/event envelopes, and `BranchFork`. It rejects unknown object properties, malformed identifiers, invalid timestamps, unsafe/non-finite or oversized JSON, invalid enum/range values, reference mismatches, and selected cross-record invariants.

The closed operation boundary adds:
- `GameCommand` and `CommandPayloads`: 23 named command variants.
- `GameEvent` and `EventPayloads`: 40 named event variants.
- `GAME_COMMAND_TYPES` / `GAME_EVENT_TYPES`: exported runtime discriminant registries.
- `parseGameCommand` / `parseGameEvent`: strict common-envelope and per-variant payload validation, rejecting unknown discriminants with stable `UNKNOWN_COMMAND` / `UNKNOWN_EVENT` codes.
- Adversarial tests for unknown variants, unknown payload properties, malformed array shapes, system-command authority, and selected event invariants.

The payload contract is deliberately bounded by the catalogue's level of detail. Opaque JSON remains for nested structures whose full domain semantics are deferred (including free-form action intent, damage packets, condition instances, and configuration maps). These contracts do not authorize an issuer or execute game rules. The legacy broad envelope interfaces remain for transport compatibility; untrusted input must pass through the closed parsers before entering the deterministic core.

## 5. Coverage boundaries

Not implemented by this task:
- Exhaustive event reducers, deterministic command execution, action economy, dice/rules resolution, or golden replay tests.
- Full nested schemas for content-defined abilities, items, spells, monsters, condition instances, damage packets, or action-intent grammar.
- AI proposal schemas, content-pack manifests, imported-save DTOs, serialized ledger-entry unions, authentication, or authorization.
- IndexedDB persistence, migration execution, or end-to-end browser/worker/AI/multiplayer tests.

These remain separate tasks; schema presence alone does not prove end-to-end feature behavior.

## 6. Verification and approval status

- TypeScript discriminated unions: **Implemented / verification pending**
- Per-variant runtime payload parsers: **Implemented / verification pending**
- Adversarial tests: **Added / execution pending**
- Strict compilation and CI: **Not yet verified for this change set**
- Owner approval of the catalogue names and payload contracts: **Pending**

The prior CI success for the baseline does not verify this new commit set. Verification must correspond to the exact final source commit.

# Deterministic rules core — Phase 1A

**Status:** Implemented slice; seed creation/commitment ownership and campaign integration remain separate.

## Scope
This module implements the first deterministic rules-package slice: a versioned seeded random stream, unbiased bounded integer sampling, d20 normal/advantage/disadvantage rolls, and ability-check resolution. It is pure TypeScript with explicit immutable input/output state. It does not mutate campaign projections or emit events itself.

## RNG contract
- Algorithm identifier: `xoshiro256ss.v1` (xoshiro256**).
- Seed: exactly 256 bits represented by 64 hexadecimal characters; split into four 64-bit state words. The all-zero state is invalid.
- `commitmentHash` is a 256-bit hexadecimal digest supplied by the campaign-creation boundary. This module validates its shape but does not calculate the commitment or generate cryptographic entropy.
- `rngEpoch` identifies a stream epoch. `drawIndex` counts every 64-bit PRNG output consumed, including rejected outputs in bounded sampling.
- Bounded integer sampling uses rejection sampling, not floating-point scaling or modulo-only sampling.
- Every function returns a new immutable state. Replaying the same algorithm, seed, epoch, draw index, and inputs produces identical output.

## D20 resolution
- Normal uses one d20; Advantage uses two and keeps the higher; Disadvantage uses two and keeps the lower.
- One or more sources of each type are retained as provenance; multiple sources do not add dice. At least one of each cancels to a normal roll.
- Result includes raw faces, kept face/index, source IDs, and stream index range.
- Ability modifier is derived as `floor((score - 10) / 2)`; the base score range is 1–30.
- Proficiency contributes once when proficient; Expertise doubles that proficiency contribution and requires proficiency.
- Situational modifiers retain source IDs and default to a combined absolute cap of 5, configurable by caller.
- Default outcome profile is `threeTier`: margin >= +5 strong success; >= 0 success; <= -5 severe failure; otherwise failure. `binary` and `fiveTier` are explicit alternatives.
- Natural 1/20 do not automatically fail/succeed ordinary ability checks. Attack-specific natural rules are outside this slice.

## Event and authority boundary
The result provides the raw faces, total, roll index range, source provenance, and next RNG state required for the caller to construct `DICE_ROLLED` and `CHECK_RESOLVED` events. This package does not choose event IDs, write the ledger, or authorize AI/client-supplied dice. Seed generation, commitment hashing/reveal policy, branch stream derivation, and authoritative command integration are deferred.

## Out of scope
Attack rolls and critical hits, saving throws, contested/passive checks, action economy, movement, damage, condition effects, command handlers, persistence, UI, and AI integration.

## Verification
Contract tests cover stable streams, draw-index advancement, bounded die ranges, advantage/disadvantage/cancellation, provenance, ability modifiers, proficiency/expertise, degree outcomes, natural-roll behavior for ordinary checks, replay equivalence, and invalid input rejection.


## Verification record

The Phase 1A implementation and its contract tests passed the repository workflow on commit `becabf47b3ab46a1e4d1966082a90e2709a74e6a` (GitHub Actions run [#46707659713](https://github.com/daltonjk2001-hub/signal-wandering-oath/actions/runs/46707659713)). Both strict TypeScript checking and the complete contract test suite succeeded. This record documents that checkpoint; the follow-up documentation-only commit is verified independently by its own CI run.

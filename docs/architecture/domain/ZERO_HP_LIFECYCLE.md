# Phase 1 — Zero-HP and Defeat Lifecycle Contract

**Document ID:** RPG-RULES-002  
**Version:** 0.1.0  
**Status:** Design proposal — owner review required  
**Depends on:** `SEMANTIC_GAMEPLAY_PROJECTION.md`, `COMMAND_EVENT_CATALOGUE.md`, `DETERMINISTIC_REDUCERS.md`  
**Rules reference:** `DnD_Master_Reference_Complete.pdf`, Part III, Section 15, page 15 (PDF page 54)  
**Scope:** Define the next semantic combat slice: zero-HP outcomes, unconsciousness, death saving throws, stabilization, and death. This is a design proposal, not an implementation.

## 1. Purpose

The semantic health slice now maintains maximum, current, and temporary HP and applies committed damage/healing facts. It deliberately does not model what happens when current HP reaches zero.

The next step is to make zero-HP outcomes explicit and replayable without treating every entity as if it followed the same lifecycle. The rules profile and explicit combat baseline must determine the applicable policy; reducers must not infer it from a generic entity name or profile JSON.

## 2. Rules basis from the project reference

The project reference describes the 2024 baseline as follows:

- Current HP cannot exceed maximum HP or fall below 0. Losing HP has no ordinary effect on a creature's capabilities until it reaches 0 HP.
- A monster normally dies immediately when it reaches 0 HP. The DM may choose to treat an individual monster like a character instead.
- A player character that reaches 0 HP without an instant-death outcome becomes Unconscious and makes Death Saving Throws at the start of its turns.
- Massive damage: if damage reduces a character to 0 HP and the remaining damage equals or exceeds that character's HP maximum, the character dies immediately.
- Death Saving Throws: a d20 result of 10 or higher is one success; 9 or lower is one failure. A natural 1 causes two failures; a natural 20 restores 1 HP. Three successes make the character Stable; three failures kill the character.
- Damage taken while at 0 HP causes one Death Saving Throw failure, or two failures if the damage is from a Critical Hit. Damage taken at 0 HP equal to or greater than the creature's HP maximum causes immediate death.
- A Stable creature remains at 0 HP and Unconscious, no longer makes Death Saving Throws, and stops being Stable if it takes damage. If not healed, it regains 1 HP after 1d4 hours.
- Healing that restores at least 1 HP to a creature at 0 HP ends the 0-HP unconscious state and resets death-save successes/failures. Temporary HP alone does not restore consciousness.
- A melee attack that would reduce a creature to 0 HP may instead reduce it to 1 HP and make it Unconscious; this nonlethal option is not the general result of any damage effect.

These statements are derived from the attached project reference. That reference is a paraphrased aid, not the official rulebook. Before treating exact edge cases as final rules, verify them against the applicable official 2024 rules text and errata, as required by the project charter.

## 3. Design principles

- HP balance and lifecycle state are separate but coordinated parts of one committed transition.
- A reducer never rolls a Death Saving Throw. The deterministic rules engine resolves the roll and commits its result.
- A committed event must carry enough information to replay the lifecycle transition without recalculating the roll.
- Zero-HP policy is explicit runtime data selected by the rules profile/content and, where permitted, a campaign/DM choice.
- A creature treated using the character-style death-save procedure must be explicitly configured that way; do not infer it solely from `identity.kind`.
- Damage at 0 HP, massive damage, healing from 0 HP, stabilization, and nonlethal melee defeat are distinct transitions.
- The first lifecycle implementation must not silently claim to implement every monster trait, instant-death effect, resurrection, or maximum-HP reduction.

## 4. Proposed runtime state

Extend each combatant health record with an explicit zero-HP policy and lifecycle state.

```ts
type ZeroHpPolicy = "death-saves" | "dies-at-zero";

type CombatantLifecycle =
  | { readonly state: "active" }
  | {
      readonly state: "unconscious";
      readonly deathSaveSuccesses: number;
      readonly deathSaveFailures: number;
    }
  | { readonly state: "stable" }
  | { readonly state: "dead"; readonly causeEventId: EventId };

interface CombatantHealthState {
  readonly entityId: EntityId;
  readonly maximumHitPoints: number;
  readonly currentHitPoints: number;
  readonly temporaryHitPoints: number;
  readonly zeroHpPolicy: ZeroHpPolicy;
  readonly lifecycle: CombatantLifecycle;
}
```

This is a proposal. The exact policy selection mechanism and whether NPCs use character-style death saves must be explicitly resolved by the approved rules profile/content. The reducer should receive a resolved `zeroHpPolicy` in the validated checkpoint baseline, not infer one.

### 4.1 State invariants

- `active` requires current HP greater than 0.
- `unconscious` and `stable` require current HP equal to 0.
- `dead` is terminal for this slice and requires a committed cause reference.
- Death-save successes and failures are each in the range 0–2 while the creature remains in the unresolved death-save state.
- A third success transitions to `stable`; a third failure transitions to `dead`. The stored counters should be capped or represented by the terminal state rather than retained as an invalid value of 3.
- A stable creature remains at 0 HP and is unconscious; the first implementation may represent this through `state: "stable"` without duplicating a separate unconscious flag.
- Receiving temporary HP at 0 HP does not change lifecycle state.
- Healing that restores at least 1 current HP transitions the creature to `active` and resets death-save counters.
- No ordinary damage/healing event may revive a `dead` combatant.

## 5. Proposed event contract changes

The current `ENTITY_DEFEATED` payload contains opaque `defeatedState`; it is not sufficient for deterministic lifecycle reduction. The current `ENTITY_STABILIZED` payload is also too small to prove the required prior state and causal check.

Proposed explicit event families (final names remain subject to owner approval):

### 5.1 Zero-HP outcome

A dedicated event records the transition after the authoritative damage resolution:

- entity ID
- cause damage event ID
- selected zero-HP policy
- resulting outcome: `unconscious`, `death-saves`, or `dead`
- for instant death, a stable reason code (for example monster-at-zero or massive-damage)

The event must not be emitted if current HP remains above zero. The event sequence must preserve the causal relationship to the damage event.

### 5.2 Death Saving Throw resolution

A dedicated event records:

- entity ID
- d20 face (1–20)
- resulting success/failure increment (including the natural-1 double-failure rule)
- resulting lifecycle outcome (`unconscious`, `stable`, `dead`, or `active` for natural 20)
- the roll event ID / causal reference

The reducer validates the prior state and the recorded transition. It does not roll or reinterpret the die. Natural 20 recovery restores exactly 1 HP as specified by the rules reference; the HP mutation and lifecycle reset must be committed atomically.

### 5.3 Stabilization

The stabilization event must identify the target and source, the successful resolution event that authorizes stabilization, and the transition to `stable`. The rules engine—not the reducer—validates the Help action and DC 10 Wisdom (Medicine) check. A stable target remains at 0 HP.

### 5.4 Damage while at 0 HP

Damage to a stable or unconscious creature at 0 HP needs a distinct validated lifecycle consequence in addition to HP/temp-HP accounting:

- stable status ends when the creature takes damage;
- character-style death-save policy records one failure, or two for damage from a Critical Hit;
- damage at 0 HP equal to or greater than maximum HP causes immediate death.

The event contract must make the critical-hit fact and the amount of damage taken at 0 HP explicit. Do not infer a Critical Hit from damage packet type or narration.

### 5.5 Nonlethal melee outcome

The rules engine must explicitly record that the qualifying attack was a melee attack and that the attacker selected the nonlethal option. The outcome is 1 HP plus Unconscious, not 0 HP plus death saves. This should not be represented as a generic `ENTITY_DEFEATED` state.

## 6. Transition ordering and atomicity

For a command that reduces a combatant to 0 HP, the engine may need to commit a sequence such as:

1. `DAMAGE_APPLIED` (resolved packet totals and actual HP/temp-HP loss)
2. explicit zero-HP lifecycle outcome event
3. any additional deterministic effects required by the selected rules

All events caused by one command remain one atomic commit. A replaying reducer must reject a lifecycle event whose cause event is absent, belongs to another target, or is not the immediately relevant committed cause under the defined ordering contract.

Damage taken at 0 HP must not be confused with the damage instance that first reduced a creature from positive HP to 0 HP. The event sequence and causal references must distinguish them.

## 7. Explicit deferrals

Unless separately specified and tested, this lifecycle slice does not implement:

- Death and resurrection magic, revival, or effects that restore a dead creature.
- Maximum HP reduced to 0 by an effect.
- Exhaustive monster-specific exceptions to the normal monster-at-zero rule.
- All instant-death spells, hazards, traps, massive damage variants, or special damage riders.
- Exhaustive condition mechanics beyond the Unconscious state consequences required by the combat slice.
- Full initiative/turn scheduling that triggers Death Saving Throws at the start of a player character's turn.
- The 1d4-hour stable recovery timer until the deterministic time/turn scheduler contract exists.

These are not silently approximated by the initial implementation.

## 8. Acceptance criteria for this design task

- [x] The current semantic health implementation and its boundaries are documented.
- [x] The project reference's zero-HP, death-save, stabilization, and nonlethal rules are summarized without reproducing sourcebook text.
- [x] The design distinguishes player-character-style death saves from the normal monster-at-zero policy.
- [x] The design separates rules resolution from deterministic event reduction.
- [ ] Owner approves the lifecycle state and event vocabulary.
- [ ] Official 2024 rules text and errata are checked for all selected mechanics.
- [ ] Event schemas, runtime validation, reducers, and transition tests are implemented.
- [ ] Exact final commit passes strict TypeScript checking and all contract tests.

## 9. Source and authority note

This proposal is based on `DnD_Master_Reference_Complete.pdf`, Part III, Section 15, PDF page 54. The project charter explicitly states that official errata and sourcebook rules take precedence over this paraphrased reference. This document does not reproduce official sourcebook wording and does not claim that the paraphrased aid independently settles every edge case.

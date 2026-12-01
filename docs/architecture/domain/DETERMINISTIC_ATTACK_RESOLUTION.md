# Deterministic attack resolution — Phase 1B

**Status:** Implemented pure rules slice; authoritative command/ledger integration remains deferred.

## Attack roll
- Uses the Phase 1A versioned RNG and shared d20 normal/Advantage/Disadvantage implementation.
- Attack modifier is the selected ability modifier plus proficiency bonus when proficient, plus the sum of explicit, source-attributed situational modifiers.
- Proficiency is applied once; no Expertise multiplier is used for attack rolls.
- The caller supplies the ability score, proficiency state/bonus, situational modifiers, target AC, and advantage/disadvantage provenance. No weapon, class, creature, or equipment profile is inferred.
- A natural 20 is a critical hit and always hits. A natural 1 always misses. Other rolls hit when the modified total is at least target AC.
- The result preserves raw dice, kept die, source provenance, stream indices, modifier breakdown, total, AC, hit, and critical status.

## Hit-probability preview
- `previewAttack` enumerates the exact d20 outcome space: 20 outcomes for normal rolls and 400 ordered pairs for Advantage or Disadvantage.
- It reports hit, miss, critical, non-critical hit, and natural-1 miss probabilities as exact integer numerator/denominator pairs and decimal values.
- It does not accept or mutate RNG state and consumes no random values.
- At least one Advantage and one Disadvantage source cancel to a normal roll, matching the shared d20 contract.

## Boundaries
This module is a pure resolver. It does not authorize an attack, spend an action/resource, select attack ability or proficiency from content, validate range/line of sight, write `ATTACK_RESOLVED` or `DICE_ROLLED` events, apply damage, roll critical damage dice, mutate campaign state, or integrate with UI/AI. Those remain separate implementation slices.

## Verification
Contract tests cover modifier composition, advantage/disadvantage, natural 20/1, exact non-consuming previews, and invalid inputs.

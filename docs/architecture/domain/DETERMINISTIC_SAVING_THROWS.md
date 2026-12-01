# Phase 1D — saving throw resolution

**Status:** Pure deterministic resolver implemented.

Saving throws use the shared d20 RNG and Advantage/Disadvantage provenance. The total is d20 + the selected ability modifier + proficiency when proficient + explicit source-attributed situational modifiers. Success occurs when total is at least the supplied DC. Natural 1 and 20 are not special automatic outcomes for saving throws in this resolver.

Spell/save DC is calculated as 8 + casting ability modifier + proficiency bonus + explicit bonuses. The caller must supply the authoritative ability score, proficiency state, bonus, DC, and modifiers; no character or feature data is inferred.

The resolver does not apply half-damage/effect-on-save policy, choose saving throw abilities from content, spend resources, or emit ledger events. Those remain ability/effect and command integration concerns.

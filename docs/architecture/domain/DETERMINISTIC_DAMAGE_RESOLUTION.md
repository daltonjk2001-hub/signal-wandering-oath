# Phase 1C — deterministic damage, mitigation, and healing

**Status:** Pure rules resolver implemented. Campaign command authorization, committed damage event construction, and projection integration remain separate integration work.

## Canonical packet order
For each packet, the resolver rolls base dice from the supplied deterministic RNG state, doubles dice count on a critical hit, and adds the fixed modifier once. It then applies immunity, resistance/vulnerability (same-type duplicates do not stack; resistance and vulnerability cancel), rounds resistance down, applies flat reductions in stable priority/source-ID order, and clamps the packet at zero. Multi-type damage remains separate by packet.

After all packet mitigation, temporary HP absorbs damage before current HP. Current HP is clamped at zero. The result includes each die face, packet breakdown, final RNG state, HP losses, and concentration save DC. The concentration DC is max(10, floor(total post-mitigation damage / 2)); damage absorbed by temporary HP still counts.

## Healing and temporary HP
Healing is a positive capped operation and cannot exceed maximum HP. Temporary HP grants replace the current amount only when the new grant is larger; they do not stack.

## Boundaries
The module does not determine whether an attack hit, select damage from weapon/spell content, mutate campaign state, schedule concentration checks/reactions, or decide zero-HP lifecycle outcomes. Those remain authoritative event/reducer responsibilities. Damage types use a core registry (bludgeoning, piercing, slashing, fire, cold, lightning, thunder, acid, poison, necrotic, radiant, psychic, force). Custom types require an explicit ruleset-versioned registry extension. Mitigation source IDs and reduction order are retained in each packet result.

## Tests
Tests cover critical dice versus fixed modifiers, immunity, resistance/vulnerability cancellation, stable reductions, temporary HP, concentration DC, healing caps, replacement temporary HP, and invalid inputs.

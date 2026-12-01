# Phase 1G — canonical condition lifecycle

**Status:** Pure condition instance lifecycle implemented.

The model follows the founding specification's condition fields and lifecycle states: applied (transient), active, suppressed, expired, and removed. Applying a condition immediately evaluates it to active or suppressed. Conditions carry unique IDs, definition/source/target provenance, applied sequence, duration, stacking group/policy, suppressor IDs, tags, and metadata.

Supported stacking policies:
- refresh: retain one matching instance and keep the longer same-kind duration;
- replace: mark prior same-group active/suppressed instances removed;
- max: retain the strongest metadata magnitude and preserve source history;
- add: permit independent instances only when the definition explicitly enables additive magnitude;
- uniqueBySource: one matching instance per source;
- suppress: retain the new instance in suppressed state while matching suppressors/conflicts exist.

Suppressors can be added and removed; a suppressed condition reactivates only when its final suppressor is removed. Turn, round, scene, rest, and concentration clocks are supported. Clocks continue while suppressed by default; definitions may explicitly pause them. Expired and removed are terminal.

## Boundaries
The caller supplies condition definitions, conflict/immunity matches, suppressor IDs, and exact tick events. This module does not discover immunity from creature profiles, calculate condition effects (except the existing typed Unconscious descriptor), manage concentration records, or emit canonical ledger events. Those are integration tasks and must remain explicit. The `max` policy uses a configurable numeric metadata key (default `magnitude`) and does not infer a game's effect strength from tags.

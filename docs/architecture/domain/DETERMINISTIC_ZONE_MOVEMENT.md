# Phase 1F — zone movement and opportunity-attack planning

**Status:** Pure movement planner and interrupt-gated commit contract implemented.

Movement validates the complete path before commit: origin occupancy, every connected edge, blocked edges, capability tags, traversal costs, difficult-footing doubling, remaining movement budget, and destination capacity. It returns a plan without mutating occupancy.

Voluntary movement while engaged identifies hostile threats that can see and reach the mover and still have a reaction. Candidates are ordered by initiative order, then stable entity ID. Forced movement, teleportation, and active Disengage protection suppress opportunity attacks by default.

Movement commit requires an explicit resolution for every planned interrupt. If any interrupt incapacitates or restrains the mover, the move is cancelled atomically and the mover remains in the origin zone; otherwise the move commits and movement points are deducted.

The planner does not model cover/line of sight, creature size/capacity tags, ally pass-through restrictions, reach profiles, teleport exceptions, reaction attack resolution, reaction reservation/consumption, or encounter occupancy mutation. It expects those facts to be supplied by the authoritative caller. The founding specification's zone-based (not grid) movement model is preserved.

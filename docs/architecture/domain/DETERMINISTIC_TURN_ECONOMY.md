# Phase 1E — action economy and turn budget

**Status:** Pure turn-budget state machine implemented.

A turn start creates an immutable budget for one actor/turn: one Action, a Bonus Action only when a feature permits it, movement points, one free object interaction, and one Reaction. Incapacitated actors receive no action/movement/reaction allocation. Each slot is consumed at most once; movement is spent in positive integer units and cannot go below zero. Free-cost effects do not consume a slot.

Disengage consumes the Action and marks the actor protected from opportunity attacks until turn end. End turn closes the budget and clears the protection flag. The next turn must be initialized explicitly with a new turn ID and authoritative actor eligibility.

This is not yet the encounter scheduler or reaction interrupt queue. It does not validate initiative order, command sequence, action feature requirements, spell/resource costs, trigger candidates, reservation/release semantics, or the interrupt-chain depth limit. Those require canonical command/event and scheduler integration.

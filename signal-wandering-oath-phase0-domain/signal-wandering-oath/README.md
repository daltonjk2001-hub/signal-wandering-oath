# Signal Wandering Oath

A greenfield, offline-first fantasy role-playing application with a deterministic rules engine and an AI Director.

## Project status
The repository is being initialized from the founding specifications. The first implementation work is Phase 0: domain contracts.

## Foundational decisions
- **Rules compatibility:** D&D-compatible, following the 2024 revised fifth edition rules as closely as practical, subject to licensing boundaries.
- **Operating model:** Offline-first. Local campaign state and persistence are primary; AI narration may use a locally configured model or a remote provider when available.
- **Entity model:** Shared identity with specialized character and creature profiles.
- **Campaign structure:** Flexible; a campaign may contain multiple worlds and multiple adventures, with an optional active adventure.
- **Identity strategy:** Branded TypeScript IDs to prevent accidental cross-entity ID substitution.

## Repository layout
- `docs/architecture/domain/` — normative domain model and invariants.
- `packages/domain/src/` — dependency-free TypeScript domain contracts.

See [the Phase 0 domain model](docs/architecture/domain/DOMAIN_MODEL.md).

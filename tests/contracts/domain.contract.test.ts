import * as assert from "node:assert/strict";
import { test } from "node:test";

import {
  asBranchId,
  asCampaignId,
  asCharacterProfileId,
  asCommandId,
  asCreatureProfileId,
  asEntityId,
  asEventId,
  asIdempotencyKey,
  asPlayerId,
  asRulesProfileId,
  asWorldId,
  type BranchFork,
  type Campaign,
  type CommandEnvelope,
  type DomainEvent,
  type GameEntity,
} from "../../packages/domain/src";

const campaignId = asCampaignId("campaign-01");
const worldId = asWorldId("world-01");
const entityId = asEntityId("entity-01");
const branchId = asBranchId("branch-main");
const playerId = asPlayerId("player-01");

const playerCharacter: GameEntity = {
  identity: {
    id: entityId,
    campaignId,
    name: "Arin",
    kind: "character",
    tags: ["player-character"],
    visibility: "party",
    createdAt: "2026-11-30T12:00:00.000Z",
    updatedAt: "2026-11-30T12:00:00.000Z",
  },
  profile: {
    id: asCharacterProfileId("character-profile-01"),
    entityId,
    characterRole: "player-character",
    playerId,
    data: {},
    schemaVersion: 1,
  },
};

const campaign: Campaign = {
  id: campaignId,
  name: "The First Road",
  rules: {
    profileId: asRulesProfileId("rules-2024"),
    profileVersion: "2024.1",
    dials: {},
  },
  contentPacks: [],
  worldIds: [worldId],
  adventureIds: [],
  entityIds: [entityId],
  branchIds: [branchId],
  createdAt: "2026-11-30T12:00:00.000Z",
  updatedAt: "2026-11-30T12:00:00.000Z",
  schemaVersion: 1,
};

const command: CommandEnvelope<{ readonly actorEntityId: string }> = {
  id: asCommandId("command-01"),
  campaignId,
  branchId,
  type: "SUBMIT_ACTION",
  payload: { actorEntityId: entityId },
  issuer: { playerId, authority: "player" },
  expectedBranchSequence: 0,
  authorityEpoch: 1,
  idempotencyKey: asIdempotencyKey("idem-01"),
  createdAt: "2026-11-30T12:00:00.000Z",
  schemaVersion: 1,
};

const committedEvent: DomainEvent<"ENTITY_CREATED", { readonly entityId: string }> = {
  id: asEventId("event-01"),
  campaignId,
  branchId,
  sequence: 1,
  authorityEpoch: 1,
  commandId: command.id,
  actorPlayerId: playerId,
  type: "ENTITY_CREATED",
  payload: { entityId },
  causedByEventIds: [],
  configRevision: 1,
  rulesetVersion: "2024.1",
  committedAt: "2026-11-30T12:00:01.000Z",
  schemaVersion: 1,
};

const fork: BranchFork = {
  newBranchId: asBranchId("branch-rewind"),
  sourceBranchId: branchId,
  sourceSequence: 1,
  createdAt: "2026-11-30T12:01:00.000Z",
};

// These assertions are compile-time contract tests. If a forbidden assignment
// becomes legal, TypeScript reports the unused @ts-expect-error directive.
// @ts-expect-error A WorldId cannot be used where a CampaignId is required.
const invalidCampaignId: Campaign["id"] = worldId;
void invalidCampaignId;

const invalidEntityCandidate = {
  identity: { ...playerCharacter.identity, kind: "character" as const },
  profile: {
    id: asCreatureProfileId("creature-profile-01"),
    entityId,
    data: {},
    schemaVersion: 1,
  },
};
// @ts-expect-error A character identity requires a character profile.
const invalidEntity: GameEntity = invalidEntityCandidate;
void invalidEntity;

// @ts-expect-error Canonical entity records expose readonly fields.
playerCharacter.identity.name = "Changed";

test("shared entity identity pairs with its player-character profile", () => {
  assert.equal(playerCharacter.identity.kind, "character");
  assert.equal(playerCharacter.profile.characterRole, "player-character");
  assert.equal(playerCharacter.identity.id, playerCharacter.profile.entityId);
  assert.equal(playerCharacter.profile.playerId, playerId);
});

test("campaign supports the approved flexible aggregate shape", () => {
  assert.deepEqual(campaign.worldIds, [worldId]);
  assert.deepEqual(campaign.adventureIds, []);
  assert.equal(campaign.activeAdventureId, undefined);
});

test("command envelope carries branch, sequence, authority and idempotency context", () => {
  assert.equal(command.expectedBranchSequence, 0);
  assert.equal(command.authorityEpoch, 1);
  assert.equal(command.issuer.authority, "player");
  assert.equal(command.idempotencyKey, "idem-01");
});

test("domain event records a committed ordered fact and its provenance", () => {
  assert.equal(committedEvent.sequence, 1);
  assert.equal(committedEvent.commandId, command.id);
  assert.equal(committedEvent.payload.entityId, entityId);
  assert.deepEqual(committedEvent.causedByEventIds, []);
});

test("branch fork references immutable source history", () => {
  assert.equal(fork.sourceBranchId, branchId);
  assert.equal(fork.sourceSequence, committedEvent.sequence);
  assert.notEqual(fork.newBranchId, fork.sourceBranchId);
});

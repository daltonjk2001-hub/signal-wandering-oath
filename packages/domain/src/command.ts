import type { BranchId, CampaignId, CommandId, EntityId, IdempotencyKey, PlayerId, UserId } from "./ids";
import type { ISODateTime, JsonValue } from "./model";

/** The untrusted transport shape. It must be narrowed with parseGameCommand before execution. */
export interface CommandEnvelope<TPayload extends JsonValue = JsonValue> {
  readonly id: CommandId; readonly campaignId: CampaignId; readonly branchId: BranchId;
  readonly type: string; readonly payload: TPayload;
  readonly issuer: { readonly userId?: UserId; readonly playerId?: PlayerId; readonly actorEntityId?: EntityId; readonly authority: "player" | "host" | "system" };
  readonly expectedBranchSequence: number; readonly authorityEpoch: number;
  readonly idempotencyKey: IdempotencyKey; readonly createdAt: ISODateTime; readonly schemaVersion: number;
}

type Id = string;
type Ids = readonly string[];
type Obj = Readonly<Record<string, JsonValue>>;
export interface CommandPayloads {
  SUBMIT_ACTION: { readonly actorEntityId: Id; readonly intent: Obj };
  MOVE: { readonly actorEntityId: Id; readonly destinationZoneId: Id; readonly pathZoneIds: Ids };
  ATTACK: { readonly actorEntityId: Id; readonly targetEntityId: Id; readonly abilityId: Id; readonly mode?: string };
  USE_ABILITY: { readonly actorEntityId: Id; readonly abilityId: Id; readonly targetEntityIds: Ids; readonly targetZoneIds?: Ids };
  USE_ITEM: { readonly actorEntityId: Id; readonly itemId: Id; readonly targetEntityIds: Ids; readonly quantity?: number };
  REACTION_CHOICE: { readonly actorEntityId: Id; readonly windowId: Id; readonly candidateId: Id; readonly choice: "accept" | "decline" };
  END_TURN: { readonly actorEntityId: Id; readonly turnId: Id };
  REST: { readonly actorEntityId: Id; readonly restType: "short" | "long"; readonly durationMinutes: number };
  LEVEL_UP_CHOICE: { readonly actorEntityId: Id; readonly targetLevel: number; readonly choiceId: Id; readonly selectedValue: JsonValue };
  OPEN_SCENE: { readonly sceneId: Id };
  CLOSE_SCENE: { readonly sceneId: Id; readonly outcome: string };
  START_ENCOUNTER: { readonly encounterId: Id; readonly participants: readonly { readonly entityId: Id; readonly zoneId: Id }[] };
  END_ENCOUNTER: { readonly encounterId: Id; readonly outcome: string };
  SET_PARTICIPANT_ZONE: { readonly encounterId: Id; readonly entityId: Id; readonly zoneId: Id };
  CONFIGURE_CAMPAIGN: { readonly changes: Obj; readonly effectiveAt: "immediate" | "nextScene" | "nextEncounter" };
  UPDATE_PLAYER_EXPERIENCE: { readonly playerId: Id; readonly preferences: Obj };
  JOIN_SESSION: { readonly playerId: Id; readonly inviteCredential: string };
  LEAVE_SESSION: { readonly playerId: Id };
  CREATE_BRANCH: { readonly sourceBranchId: Id; readonly sourceSequence: number; readonly name: string };
  SWITCH_BRANCH: { readonly branchId: Id };
  RESOLVE_REACTION_TIMEOUT: { readonly windowId: Id; readonly timedOutCandidateIds: Ids };
  ADVANCE_ENCOUNTER_SCHEDULER: { readonly encounterId: Id; readonly schedulerToken: string };
  APPLY_CONTENT_MIGRATION: { readonly migrationId: Id; readonly fromVersion: string; readonly toVersion: string };
}
export const GAME_COMMAND_TYPES = [ "SUBMIT_ACTION","MOVE","ATTACK","USE_ABILITY","USE_ITEM","REACTION_CHOICE","END_TURN","REST","LEVEL_UP_CHOICE","OPEN_SCENE","CLOSE_SCENE","START_ENCOUNTER","END_ENCOUNTER","SET_PARTICIPANT_ZONE","CONFIGURE_CAMPAIGN","UPDATE_PLAYER_EXPERIENCE","JOIN_SESSION","LEAVE_SESSION","CREATE_BRANCH","SWITCH_BRANCH","RESOLVE_REACTION_TIMEOUT","ADVANCE_ENCOUNTER_SCHEDULER","APPLY_CONTENT_MIGRATION" ] as const;\nexport type GameCommandType = typeof GAME_COMMAND_TYPES[number];
export type GameCommand = { readonly [K in GameCommandType]: CommandEnvelope<CommandPayloads[K]> & { readonly type: K } }[GameCommandType];
export type PlayerGameCommand = Exclude<GameCommand, { readonly type: "RESOLVE_REACTION_TIMEOUT" | "ADVANCE_ENCOUNTER_SCHEDULER" | "APPLY_CONTENT_MIGRATION" }>;
export function assertNeverCommand(value: never): never { throw new Error("Unhandled game command: " + String(value)); }

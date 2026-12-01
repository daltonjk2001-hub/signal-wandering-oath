/**
 * Branded identifiers for the canonical domain.
 * Branding prevents accidental cross-use at compile time; it is not runtime validation.
 */
declare const idBrand: unique symbol;

export type Brand<T, Name extends string> = T & {
  readonly [idBrand]: Name;
};

export type CampaignId = Brand<string, "CampaignId">;
export type WorldId = Brand<string, "WorldId">;
export type AdventureId = Brand<string, "AdventureId">;
export type EntityId = Brand<string, "EntityId">;
export type CharacterProfileId = Brand<string, "CharacterProfileId">;
export type CreatureProfileId = Brand<string, "CreatureProfileId">;
export type LocationId = Brand<string, "LocationId">;
export type ZoneId = Brand<string, "ZoneId">;
export type SceneId = Brand<string, "SceneId">;
export type EncounterId = Brand<string, "EncounterId">;
export type EngagementId = Brand<string, "EngagementId">;
export type CommandId = Brand<string, "CommandId">;
export type EventId = Brand<string, "EventId">;
export type BranchId = Brand<string, "BranchId">;
export type ContentPackId = Brand<string, "ContentPackId">;
export type PlayerId = Brand<string, "PlayerId">;
export type UserId = Brand<string, "UserId">;
export type RulesProfileId = Brand<string, "RulesProfileId">;
export type IdempotencyKey = Brand<string, "IdempotencyKey">;

/** Use only after validating external input at the relevant boundary. */
export const asCampaignId = (value: string): CampaignId => value as CampaignId;
export const asWorldId = (value: string): WorldId => value as WorldId;
export const asAdventureId = (value: string): AdventureId => value as AdventureId;
export const asEntityId = (value: string): EntityId => value as EntityId;
export const asCharacterProfileId = (value: string): CharacterProfileId => value as CharacterProfileId;
export const asCreatureProfileId = (value: string): CreatureProfileId => value as CreatureProfileId;
export const asLocationId = (value: string): LocationId => value as LocationId;
export const asZoneId = (value: string): ZoneId => value as ZoneId;
export const asSceneId = (value: string): SceneId => value as SceneId;
export const asEncounterId = (value: string): EncounterId => value as EncounterId;
export const asEngagementId = (value: string): EngagementId => value as EngagementId;
export const asCommandId = (value: string): CommandId => value as CommandId;
export const asEventId = (value: string): EventId => value as EventId;
export const asBranchId = (value: string): BranchId => value as BranchId;
export const asContentPackId = (value: string): ContentPackId => value as ContentPackId;
export const asPlayerId = (value: string): PlayerId => value as PlayerId;
export const asUserId = (value: string): UserId => value as UserId;
export const asRulesProfileId = (value: string): RulesProfileId => value as RulesProfileId;
export const asIdempotencyKey = (value: string): IdempotencyKey => value as IdempotencyKey;

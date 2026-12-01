import type {
  AdventureId, BranchId, CampaignId, CharacterProfileId, ContentPackId,
  CreatureProfileId, EntityId, EncounterId, LocationId, PlayerId,
  RulesProfileId, SceneId, ZoneId, WorldId,
} from "./ids";

export type ISODateTime = string;
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export interface EntityIdentity {
  readonly id: EntityId;
  readonly campaignId: CampaignId;
  readonly name: string;
  readonly kind: "character" | "creature";
  readonly tags: readonly string[];
  readonly createdAt: ISODateTime;
  readonly updatedAt: ISODateTime;
}

export interface CharacterProfile {
  readonly id: CharacterProfileId;
  readonly entityId: EntityId;
  readonly characterRole: "player-character" | "non-player-character";
  readonly playerId?: PlayerId;
  readonly data: Readonly<Record<string, JsonValue>>;
  readonly schemaVersion: number;
}

export interface CreatureProfile {
  readonly id: CreatureProfileId;
  readonly entityId: EntityId;
  readonly creatureType?: string;
  readonly data: Readonly<Record<string, JsonValue>>;
  readonly schemaVersion: number;
}

export interface GameEntity {
  readonly identity: EntityIdentity;
  readonly characterProfile?: CharacterProfile;
  readonly creatureProfile?: CreatureProfile;
}

export interface CampaignRules {
  readonly profileId: RulesProfileId;
  readonly profileVersion: string;
  /** Shared mechanical options only; presentation preferences belong to player settings. */
  readonly dials: Readonly<Record<string, JsonValue>>;
}

export interface Campaign {
  readonly id: CampaignId;
  readonly name: string;
  readonly rules: CampaignRules;
  readonly worldIds: readonly WorldId[];
  readonly adventureIds: readonly AdventureId[];
  readonly entityIds: readonly EntityId[];
  readonly branchIds: readonly BranchId[];
  readonly activeAdventureId?: AdventureId;
  readonly createdAt: ISODateTime;
  readonly updatedAt: ISODateTime;
  readonly schemaVersion: number;
}

export interface World {
  readonly id: WorldId;
  readonly campaignId: CampaignId;
  readonly name: string;
  readonly locationIds: readonly LocationId[];
  readonly metadata: Readonly<Record<string, JsonValue>>;
}

export interface Adventure {
  readonly id: AdventureId;
  readonly campaignId: CampaignId;
  readonly worldId: WorldId;
  readonly name: string;
  readonly sceneIds: readonly SceneId[];
  readonly status: "planned" | "active" | "completed" | "archived";
  readonly metadata: Readonly<Record<string, JsonValue>>;
}

export interface Location {
  readonly id: LocationId;
  readonly campaignId: CampaignId;
  readonly worldId: WorldId;
  readonly name: string;
  readonly description?: string;
  readonly zoneIds: readonly ZoneId[];
  readonly tags: readonly string[];
}

export interface Zone {
  readonly id: ZoneId;
  readonly campaignId: CampaignId;
  readonly locationId: LocationId;
  readonly name: string;
  readonly adjacentZoneIds: readonly ZoneId[];
  readonly features: readonly string[];
  readonly hazards: readonly string[];
}

export interface Scene {
  readonly id: SceneId;
  readonly campaignId: CampaignId;
  readonly adventureId: AdventureId;
  readonly locationId?: LocationId;
  readonly encounterId?: EncounterId;
  readonly title: string;
  readonly status: "pending" | "active" | "resolved" | "archived";
}

export interface Encounter {
  readonly id: EncounterId;
  readonly campaignId: CampaignId;
  readonly sceneId: SceneId;
  readonly participantEntityIds: readonly EntityId[];
  readonly activeZoneIds: readonly ZoneId[];
  readonly status: "pending" | "active" | "resolved" | "abandoned";
}

export interface Branch {
  readonly id: BranchId;
  readonly campaignId: CampaignId;
  readonly name: string;
  readonly parentBranchId?: BranchId;
  readonly forkedFromSequence?: number;
  readonly headSequence: number;
  readonly createdAt: ISODateTime;
}

export interface ContentPackReference {
  readonly id: ContentPackId;
  readonly version: string;
  readonly contentHash: string;
}

export interface CampaignContent {
  readonly campaignId: CampaignId;
  readonly packs: readonly ContentPackReference[];
}

import type {
  AdventureId, BranchId, CampaignId, CharacterProfileId, ContentPackId,
  CreatureProfileId, EngagementId, EntityId, EncounterId, LocationId,
  PlayerId, RulesProfileId, SceneId, ZoneId, WorldId,
} from "./ids";

export type ISODateTime = string;
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export type EntityVisibility = "public" | "party" | "secret";

export interface EntityIdentity {
  readonly id: EntityId;
  readonly campaignId: CampaignId;
  readonly name: string;
  readonly kind: "character" | "creature";
  readonly tags: readonly string[];
  readonly visibility: EntityVisibility;
  readonly createdAt: ISODateTime;
  readonly updatedAt: ISODateTime;
}

interface CharacterProfileBase {
  readonly id: CharacterProfileId;
  readonly entityId: EntityId;
  readonly data: Readonly<Record<string, JsonValue>>;
  readonly schemaVersion: number;
}

export interface PlayerCharacterProfile extends CharacterProfileBase {
  readonly characterRole: "player-character";
  readonly playerId: PlayerId;
}

export interface NonPlayerCharacterProfile extends CharacterProfileBase {
  readonly characterRole: "non-player-character";
  readonly playerId?: never;
}

export type CharacterProfile =
  | PlayerCharacterProfile
  | NonPlayerCharacterProfile;

export interface CreatureProfile {
  readonly id: CreatureProfileId;
  readonly entityId: EntityId;
  readonly creatureType?: string;
  readonly data: Readonly<Record<string, JsonValue>>;
  readonly schemaVersion: number;
}

/** Exactly one specialized profile is required, and it must match identity.kind. */
export type GameEntity =
  | {
      readonly identity: EntityIdentity & { readonly kind: "character" };
      readonly profile: CharacterProfile;
    }
  | {
      readonly identity: EntityIdentity & { readonly kind: "creature" };
      readonly profile: CreatureProfile;
    };

export interface CampaignRules {
  readonly profileId: RulesProfileId;
  readonly profileVersion: string;
  /** Shared mechanical options only; presentation preferences belong to player settings. */
  readonly dials: Readonly<Record<string, JsonValue>>;
}

export interface ContentPackReference {
  readonly id: ContentPackId;
  readonly version: string;
  readonly contentHash: string;
}

export interface Campaign {
  readonly id: CampaignId;
  readonly name: string;
  readonly rules: CampaignRules;
  readonly contentPacks: readonly ContentPackReference[];
  readonly worldIds: readonly WorldId[];
  readonly adventureIds: readonly AdventureId[];
  readonly entityIds: readonly EntityId[];
  readonly branchIds: readonly BranchId[];
  /** The one selected active adventure, if any. Must agree with Adventure.status. */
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
  readonly schemaVersion: number;
}

export interface Adventure {
  readonly id: AdventureId;
  readonly campaignId: CampaignId;
  readonly worldId: WorldId;
  readonly name: string;
  readonly sceneIds: readonly SceneId[];
  readonly status: "planned" | "active" | "completed" | "archived";
  readonly metadata: Readonly<Record<string, JsonValue>>;
  readonly schemaVersion: number;
}

export interface Location {
  readonly id: LocationId;
  readonly campaignId: CampaignId;
  readonly worldId: WorldId;
  readonly name: string;
  readonly description?: string;
  readonly zoneIds: readonly ZoneId[];
  readonly tags: readonly string[];
  readonly schemaVersion: number;
}

export interface Zone {
  readonly id: ZoneId;
  readonly campaignId: CampaignId;
  readonly locationId: LocationId;
  readonly name: string;
  readonly adjacentZoneIds: readonly ZoneId[];
  readonly features: readonly string[];
  readonly hazards: readonly string[];
  readonly schemaVersion: number;
}

export interface Scene {
  readonly id: SceneId;
  readonly campaignId: CampaignId;
  readonly adventureId: AdventureId;
  readonly locationId?: LocationId;
  readonly encounterIds: readonly EncounterId[];
  readonly title: string;
  readonly status: "pending" | "active" | "resolved" | "archived";
  readonly schemaVersion: number;
}

export interface EncounterParticipant {
  readonly entityId: EntityId;
  /** Current named zone in this encounter; no coordinate/grid position is stored. */
  readonly zoneId: ZoneId;
}

export interface Engagement {
  readonly id: EngagementId;
  readonly encounterId: EncounterId;
  readonly entityA: EntityId;
  readonly entityB: EntityId;
  readonly createdAtSequence: number;
  readonly createdBy: "attack" | "move" | "grapple" | "zone-entry" | "manual-rule";
  readonly active: boolean;
}

export interface Encounter {
  readonly id: EncounterId;
  readonly campaignId: CampaignId;
  readonly sceneId: SceneId;
  readonly participants: readonly EncounterParticipant[];
  readonly engagements: readonly Engagement[];
  readonly status: "pending" | "active" | "resolved" | "abandoned";
  readonly schemaVersion: number;
}

export interface Branch {
  readonly id: BranchId;
  readonly campaignId: CampaignId;
  readonly name: string;
  readonly parentBranchId?: BranchId;
  readonly forkedFromSequence?: number;
  /** Last committed event sequence on this branch. */
  readonly headSequence: number;
  readonly createdAt: ISODateTime;
  readonly schemaVersion: number;
}

import type {
  BranchId, CampaignId, CommandId, EntityId, IdempotencyKey, PlayerId, UserId,
} from "./ids";
import type { ISODateTime, JsonValue } from "./model";

export interface CommandEnvelope<TPayload extends JsonValue = JsonValue> {
  readonly id: CommandId;
  readonly campaignId: CampaignId;
  readonly branchId: BranchId;
  readonly type: string;
  readonly payload: TPayload;
  readonly issuer: {
    readonly userId?: UserId;
    readonly playerId?: PlayerId;
    readonly actorEntityId?: EntityId;
    readonly authority: "player" | "host" | "system";
  };
  /** Expected committed event sequence on branchId. */
  readonly expectedBranchSequence: number;
  /** Fencing value for the currently authorized session authority. */
  readonly authorityEpoch: number;
  readonly idempotencyKey: IdempotencyKey;
  readonly createdAt: ISODateTime;
  readonly schemaVersion: number;
}

/**
 * AI output is a proposal, not an authorized command.
 * The authority validates and authorizes it before translating it into
 * an ordinary CommandEnvelope with an accountable issuer.
 */

import type { CampaignId, BranchId, CommandId, IdempotencyKey, UserId, EntityId } from "./ids";
import type { ISODateTime, JsonValue } from "./model";

export interface CommandEnvelope<TPayload extends JsonValue = JsonValue> {
  readonly id: CommandId;
  readonly campaignId: CampaignId;
  readonly branchId: BranchId;
  readonly type: string;
  readonly payload: TPayload;
  readonly issuer: {
    readonly userId?: UserId;
    readonly actorEntityId?: EntityId;
    readonly authority: "player" | "host" | "system" | "ai-proposal";
  };
  readonly expectedSequence: number;
  readonly idempotencyKey: IdempotencyKey;
  readonly createdAt: ISODateTime;
  readonly schemaVersion: number;
}

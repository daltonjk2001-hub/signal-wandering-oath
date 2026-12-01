import type { BranchId, CampaignId, CommandId, EventId } from "./ids";
import type { ISODateTime, JsonValue } from "./model";

export interface DomainEvent<TPayload extends JsonValue = JsonValue> {
  readonly id: EventId;
  readonly campaignId: CampaignId;
  readonly branchId: BranchId;
  /** Monotonically increasing within this branch. */
  readonly sequence: number;
  readonly commandId: CommandId;
  readonly type: string;
  readonly payload: TPayload;
  readonly committedAt: ISODateTime;
  readonly schemaVersion: number;
}

export interface BranchFork {
  readonly newBranchId: BranchId;
  readonly sourceBranchId: BranchId;
  readonly sourceSequence: number;
  readonly createdAt: ISODateTime;
}

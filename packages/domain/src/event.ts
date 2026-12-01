import type { BranchId, CampaignId, CommandId, EventId, PlayerId } from "./ids";
import type { ISODateTime, JsonValue } from "./model";

export interface DomainEvent<
  TType extends string = string,
  TPayload extends JsonValue = JsonValue,
> {
  readonly id: EventId;
  readonly campaignId: CampaignId;
  readonly branchId: BranchId;
  /** Monotonically increasing committed event sequence within this branch. */
  readonly sequence: number;
  readonly authorityEpoch: number;
  /** Absent only for explicitly modeled system-originated events. */
  readonly commandId?: CommandId;
  readonly actorPlayerId?: PlayerId;
  /** Event discriminant; concrete event catalogue must be a closed union. */
  readonly type: TType;
  readonly payload: TPayload;
  readonly causedByEventIds: readonly EventId[];
  readonly configRevision: number;
  readonly rulesetVersion: string;
  readonly committedAt: ISODateTime;
  readonly schemaVersion: number;
}

/** A branch fork points to immutable history on its source branch. */
export interface BranchFork {
  readonly newBranchId: BranchId;
  readonly sourceBranchId: BranchId;
  readonly sourceSequence: number;
  readonly createdAt: ISODateTime;
}

import type { BranchId, CampaignId, EventId } from "./ids";
import type { GameEvent } from "./event";
import type { CampaignProjection } from "./projection";

export type ReducerErrorCode =
  | "CAMPAIGN_MISMATCH"
  | "BRANCH_MISMATCH"
  | "SEQUENCE_GAP"
  | "DUPLICATE_EVENT"
  | "AUTHORITY_EPOCH_MISMATCH"
  | "CONFIG_REVISION_MISMATCH"
  | "RULESET_VERSION_MISMATCH"
  | "INVALID_TRANSITION"
  | "UNKNOWN_REFERENCE";

export interface ReducerErrorContext {
  readonly eventId?: EventId;
  readonly eventType?: GameEvent["type"];
  readonly campaignId?: CampaignId;
  readonly branchId?: BranchId;
  readonly expected?: string | number;
  readonly actual?: string | number;
}

export class ReducerError extends Error {
  readonly code: ReducerErrorCode;
  readonly context: Readonly<ReducerErrorContext>;

  constructor(code: ReducerErrorCode, message: string, context: ReducerErrorContext = {}) {
    super(message);
    this.name = "ReducerError";
    this.code = code;
    this.context = Object.freeze({ ...context });
  }
}

/**
 * Validate event ordering and projection compatibility before any reducer work.
 * This function is pure and does not mutate either argument.
 */
export function assertReducerEventEnvelope(
  state: CampaignProjection,
  event: GameEvent,
): void {
  const context: ReducerErrorContext = {
    eventId: event.id,
    eventType: event.type,
    campaignId: event.campaignId,
    branchId: event.branchId,
  };

  if (event.campaignId !== state.campaignId) {
    throw new ReducerError("CAMPAIGN_MISMATCH", "Event belongs to another campaign", {
      ...context, expected: state.campaignId, actual: event.campaignId,
    });
  }
  if (event.branchId !== state.branchId) {
    throw new ReducerError("BRANCH_MISMATCH", "Event belongs to another branch", {
      ...context, expected: state.branchId, actual: event.branchId,
    });
  }
  if (state.appliedEventIds[event.id] === true) {
    throw new ReducerError("DUPLICATE_EVENT", "Event has already been applied", context);
  }
  const expectedSequence = state.headSequence + 1;
  if (event.sequence !== expectedSequence) {
    throw new ReducerError("SEQUENCE_GAP", "Event sequence is not contiguous", {
      ...context, expected: expectedSequence, actual: event.sequence,
    });
  }

  if (event.type === "AUTHORITY_EPOCH_CHANGED") {
    if (event.payload.previousEpoch !== state.authorityEpoch ||
        event.payload.newEpoch !== state.authorityEpoch + 1 ||
        event.authorityEpoch !== event.payload.newEpoch) {
      throw new ReducerError("AUTHORITY_EPOCH_MISMATCH", "Authority transition must advance exactly one epoch", {
        ...context, expected: state.authorityEpoch + 1, actual: event.authorityEpoch,
      });
    }
  } else if (event.authorityEpoch !== state.authorityEpoch) {
    throw new ReducerError("AUTHORITY_EPOCH_MISMATCH", "Event authority epoch does not match projection", {
      ...context, expected: state.authorityEpoch, actual: event.authorityEpoch,
    });
  }

  if (event.type === "CAMPAIGN_CONFIG_CHANGED") {
    if (event.payload.previousRevision !== state.configRevision ||
        event.payload.configRevision !== state.configRevision + 1 ||
        event.configRevision !== event.payload.configRevision) {
      throw new ReducerError("CONFIG_REVISION_MISMATCH", "Configuration change must advance exactly one revision", {
        ...context, expected: state.configRevision + 1, actual: event.configRevision,
      });
    }
  } else if (event.configRevision !== state.configRevision) {
    throw new ReducerError("CONFIG_REVISION_MISMATCH", "Event configuration revision does not match projection", {
      ...context, expected: state.configRevision, actual: event.configRevision,
    });
  }

  if (event.type === "CONTENT_MIGRATION_APPLIED") {
    if (event.rulesetVersion !== state.rulesetVersion &&
        event.payload.toVersion !== event.rulesetVersion) {
      throw new ReducerError("RULESET_VERSION_MISMATCH", "Migration event ruleset version must match its target version", {
        ...context, expected: event.payload.toVersion, actual: event.rulesetVersion,
      });
    }
  } else if (event.rulesetVersion !== state.rulesetVersion) {
    throw new ReducerError("RULESET_VERSION_MISMATCH", "Event ruleset version does not match projection", {
      ...context, expected: state.rulesetVersion, actual: event.rulesetVersion,
    });
  }
}

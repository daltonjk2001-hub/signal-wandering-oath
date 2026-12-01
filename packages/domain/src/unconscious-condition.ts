import type { CombatantLifecycle } from "./projection";

export type UnconsciousSavingThrowAbility = "strength" | "dexterity";

/**
 * Rules-facing effects of the 2024 Unconscious condition.
 *
 * These are condition effects, not a resolved attack/save result. Other sources
 * of Advantage and Disadvantage must still be combined by the eventual rules engine.
 */
export interface UnconsciousConditionEffects {
  readonly incapacitated: {
    readonly canTakeActions: false;
    readonly canTakeBonusActions: false;
    readonly canTakeReactions: false;
    readonly concentration: "broken";
    readonly canSpeak: false;
    readonly initiativeRoll: "disadvantage";
  };
  readonly prone: true;
  readonly dropsHeldItems: true;
  readonly speed: {
    readonly feet: 0;
    readonly canIncrease: false;
  };
  readonly attackRollsAgainstTarget: "advantage";
  readonly savingThrowsAutomaticallyFail: readonly UnconsciousSavingThrowAbility[];
  readonly automaticCriticalHit: {
    readonly onHitWithinFeet: 5;
  };
  readonly awareOfSurroundings: false;
  readonly remainsProneWhenConditionEnds: true;
}

/** Immutable 2024 Basic Rules condition definition, including Incapacitated effects. */
export const UNCONSCIOUS_CONDITION_EFFECTS: UnconsciousConditionEffects = Object.freeze({
  incapacitated: Object.freeze({
    canTakeActions: false,
    canTakeBonusActions: false,
    canTakeReactions: false,
    concentration: "broken",
    canSpeak: false,
    initiativeRoll: "disadvantage",
  }),
  prone: true,
  dropsHeldItems: true,
  speed: Object.freeze({ feet: 0, canIncrease: false }),
  attackRollsAgainstTarget: "advantage",
  savingThrowsAutomaticallyFail: Object.freeze(["strength", "dexterity"] as const),
  automaticCriticalHit: Object.freeze({ onHitWithinFeet: 5 }),
  awareOfSurroundings: false,
  remainsProneWhenConditionEnds: true,
});

/**
 * Resolve whether the health lifecycle currently implies Unconscious.
 * Stable and nonlethal-knockout states also carry the condition; death does not.
 */
export function getUnconsciousConditionEffects(
  lifecycle: CombatantLifecycle,
): UnconsciousConditionEffects | undefined {
  switch (lifecycle.state) {
    case "unconscious":
    case "stable":
    case "knocked-out":
      return UNCONSCIOUS_CONDITION_EFFECTS;
    case "active":
    case "dead":
      return undefined;
  }
}

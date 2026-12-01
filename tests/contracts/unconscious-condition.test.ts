import { test } from "node:test";
import * as assert from "node:assert/strict";
import {
  getUnconsciousConditionEffects,
  UNCONSCIOUS_CONDITION_EFFECTS,
} from "../../packages/domain/src/unconscious-condition";
import type { CombatantLifecycle } from "../../packages/domain/src/projection";

test("Unconscious condition exposes the complete 2024 effect contract", () => {
  const effects = UNCONSCIOUS_CONDITION_EFFECTS;
  assert.equal(effects.incapacitated.canTakeActions, false);
  assert.equal(effects.incapacitated.canTakeBonusActions, false);
  assert.equal(effects.incapacitated.canTakeReactions, false);
  assert.equal(effects.incapacitated.concentration, "broken");
  assert.equal(effects.incapacitated.canSpeak, false);
  assert.equal(effects.incapacitated.initiativeRoll, "disadvantage");
  assert.equal(effects.prone, true);
  assert.equal(effects.dropsHeldItems, true);
  assert.deepEqual(effects.speed, { feet: 0, canIncrease: false });
  assert.equal(effects.attackRollsAgainstTarget, "advantage");
  assert.deepEqual(effects.savingThrowsAutomaticallyFail, ["strength", "dexterity"]);
  assert.equal(effects.automaticCriticalHit.onHitWithinFeet, 5);
  assert.equal(effects.awareOfSurroundings, false);
  assert.equal(effects.remainsProneWhenConditionEnds, true);
  assert.equal(Object.isFrozen(effects), true);
  assert.equal(Object.isFrozen(effects.incapacitated), true);
  assert.equal(Object.isFrozen(effects.speed), true);
});

test("0-HP unconscious, stable, and nonlethal knockout lifecycle states imply Unconscious", () => {
  const lifecycles: CombatantLifecycle[] = [
    { state: "unconscious", deathSaveSuccesses: 0, deathSaveFailures: 0 },
    { state: "stable" },
    { state: "knocked-out", shortRestStartedAtEventId: "event-knockout" as never },
  ];
  for (const lifecycle of lifecycles) {
    assert.equal(getUnconsciousConditionEffects(lifecycle), UNCONSCIOUS_CONDITION_EFFECTS);
  }
});

test("active and dead lifecycle states do not imply Unconscious", () => {
  assert.equal(getUnconsciousConditionEffects({ state: "active" }), undefined);
  assert.equal(
    getUnconsciousConditionEffects({ state: "dead", causeEventId: "event-death" as never }),
    undefined,
  );
});

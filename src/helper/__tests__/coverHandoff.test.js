import { describe, expect, it } from "vitest";
import {
  COVER_EASE,
  COVER_HOLD_Y,
  COVER_REVEAL_Y,
  barReveal,
  coverJump,
  coverProgress,
  easeToward,
  inkBlend,
  wordmarkFade,
} from "../coverHandoff";

describe("coverHandoff", () => {
  it("rests the logo through a first small scroll, then travels to the reveal", () => {
    // One notch of a mouse wheel (about 100px) used to finish the change.
    expect(COVER_HOLD_Y).toBeGreaterThanOrEqual(56);
    expect(COVER_REVEAL_Y - COVER_HOLD_Y).toBeGreaterThanOrEqual(200);
    expect(coverProgress(0)).toBe(0);
    expect(coverProgress(COVER_HOLD_Y)).toBe(0);
    expect(coverProgress(100)).toBeLessThan(0.1);
    expect(coverProgress((COVER_HOLD_Y + COVER_REVEAL_Y) / 2)).toBe(0.5);
    expect(coverProgress(COVER_REVEAL_Y)).toBe(1);
    expect(coverProgress(5000)).toBe(1);
    expect(coverProgress(-20)).toBe(0);
  });

  it("brings the bar in over the last stretch, the ground ahead of the ink", () => {
    expect(barReveal(0)).toBe(0);
    expect(barReveal(0.5)).toBe(0);
    expect(barReveal(1)).toBe(1);
    expect(inkBlend(0.7)).toBe(0);
    expect(inkBlend(1)).toBe(1);
    // The logo never turns white before there is ground to read it on.
    for (let p = 0; p <= 1; p += 0.01)
      expect(barReveal(p)).toBeGreaterThanOrEqual(inkBlend(p));
  });

  it("has put the wordmark away before the bar's ground shows", () => {
    expect(wordmarkFade(0)).toBe(1);
    expect(wordmarkFade(0.25)).toBe(0.5);
    for (let p = 0; p <= 1; p += 0.01)
      if (barReveal(p) > 0) expect(wordmarkFade(p)).toBe(0);
  });

  it("eases toward the scroll's answer and lands on it exactly", () => {
    const first = easeToward(0, 1, 1 / 60);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.2);
    // After one time constant, 63% of the way.
    expect(easeToward(0, 1, COVER_EASE)).toBeCloseTo(0.5, 0);
    let shown = 0;
    let frames = 0;
    while (shown !== 1 && frames < 1000) {
      shown = easeToward(shown, 1, 1 / 60);
      frames += 1;
    }
    expect(shown).toBe(1);
    // About a second at 60 frames a second, and no longer.
    expect(frames).toBeLessThan(70);
    // Back the other way, and with no frame time (the first frame).
    expect(easeToward(1, 0, 0)).toBeLessThan(1);
    // A long pause between frames is not one big step past the target.
    expect(easeToward(0, 1, 5)).toBeLessThanOrEqual(1);
  });

  it("calls most of a screen in one event a jump", () => {
    expect(coverJump(100, 900)).toBe(false);
    expect(coverJump(-320, 900)).toBe(false);
    expect(coverJump(700, 900)).toBe(true);
    expect(coverJump(-5000, 900)).toBe(true);
  });
});

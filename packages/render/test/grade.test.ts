import { describe, expect, it } from "vitest";

import { LIFE_ADVICE_V1 } from "@film/templates";

import { gradeTransfer, UNMEASURED } from "../src/grade/grade.js";
import { coverSize, framePhoto, frameStyle } from "../src/framing/photoFraming.js";

const grade = LIFE_ADVICE_V1.styling.grade;
if (grade === undefined) throw new Error("life-advice@1 has no grade");

/** Limited-range luma code to the 0..1 value the browser decodes. */
const unit = (code: number): number => (code - 16) / 219;
const apply = (t: { slope: number; intercept: number }, code: number): number =>
  t.slope * unit(code) + t.intercept;

describe("grade", () => {
  it("puts a picture's darkest and brightest tenth where the reference has them", () => {
    // Before casting: green has a gain of 1 in life-advice@1.
    const t = gradeTransfer({ low: 50, high: 190, warmth: 20 }, grade);
    expect(apply(t.green, 50)).toBeCloseTo(unit(grade.black), 6);
    expect(apply(t.green, 190)).toBeCloseTo(unit(grade.white), 6);
  });

  it("lifts the October film's flat takes into place rather than washing them out", () => {
    // The real browser film measured 59.5..178: already lifted. A fixed lift
    // would raise its blacks further; matching brings them down to 28.
    const t = gradeTransfer({ low: 59.5, high: 178, warmth: 25 }, grade);
    expect(apply(t.green, 59.5)).toBeCloseTo(unit(grade.black), 6);
    expect(apply(t.green, 178)).toBeCloseTo(unit(grade.white), 6);
  });

  it("will not stretch a near-flat picture into noise", () => {
    // The generated test photograph measures 108..111.
    const t = gradeTransfer({ low: 108, high: 111, warmth: 0 }, grade);
    expect(t.green.slope).toBeCloseTo(grade.maxStretch, 6);
    // Held at the limit, it still centres on the middle of the target range.
    const middle = apply(t.green, 109.5);
    expect(middle).toBeCloseTo((unit(grade.black) + unit(grade.white)) / 2, 6);
  });

  it("grades an unmeasured picture as a typical take", () => {
    expect(gradeTransfer(undefined, grade)).toEqual(gradeTransfer(UNMEASURED, grade));
  });

  it("leaves a picture as warm as the reference alone", () => {
    // The real October interview take measured warmth 26; the target is 27.
    const t = gradeTransfer({ low: 66, high: 179, warmth: 26 }, grade);
    // Within 1% of neutral either way.
    expect(Math.abs(t.red.slope / t.green.slope - 1)).toBeLessThan(0.01);
    expect(Math.abs(t.blue.slope / t.green.slope - 1)).toBeLessThan(0.01);
  });

  it("warms a daylight clip part of the way, more red and less blue", () => {
    // The real daylight clip measured warmth 4.
    const t = gradeTransfer({ low: 40, high: 191, warmth: 4 }, grade);
    expect(t.red.slope).toBeGreaterThan(t.green.slope);
    expect(t.blue.slope).toBeLessThan(t.green.slope);
    // 60% of the way from 4 to 27 is +13.8 warmth: a balance near 0.116.
    expect(t.red.slope / t.green.slope - 1).toBeCloseTo((0.6 * 23) / 119, 3);
  });

  it("never pushes the balance past its limit", () => {
    const t = gradeTransfer({ low: 40, high: 191, warmth: -80 }, grade);
    expect(t.red.slope / t.green.slope - 1).toBeCloseTo(grade.warmth.maxGain, 6);
  });
});

describe("framing is drawn at sub-pixel positions", () => {
  const input = {
    sourceWidth: 3000,
    sourceHeight: 2000,
    outWidth: 1440,
    outHeight: 1080,
    focalPoint: { x: 0.5, y: 0.5 },
    motion: "panRight" as const,
    intensity: 0.5,
  };
  const base = coverSize(input);

  it("keeps the element's size fixed while it moves", () => {
    const sizes = [0, 0.37, 0.81].map((progress) => {
      const style = frameStyle(framePhoto({ ...input, progress }), base);
      return [style.width, style.height];
    });
    expect(new Set(sizes.map((s) => s.join("x"))).size).toBe(1);
  });

  it("moves by fractions of a pixel from one frame to the next", () => {
    // 150 frames of a five-second pan at 30 fps.
    const xs = Array.from({ length: 150 }, (_, i) => {
      const style = frameStyle(framePhoto({ ...input, progress: i / 149 }), base);
      const match = /translate3d\((-?[0-9.]+)px/.exec(style.transform);
      return Number(match?.[1]);
    });
    const steps = xs.slice(1).map((x, i) => x - (xs[i] ?? 0));
    // Every frame moves, none by a whole pixel: the old left/top styling
    // rounded these and repeated frames.
    expect(steps.every((d) => d !== 0)).toBe(true);
    expect(steps.some((d) => !Number.isInteger(d))).toBe(true);
    expect(Math.max(...steps.map(Math.abs))).toBeLessThan(1);
  });

  it("reaches the frame's size by scaling the base", () => {
    const frame = framePhoto({ ...input, motion: "in", progress: 0.6 });
    const style = frameStyle(frame, base);
    const scale = /scale\(([0-9.]+),/.exec(style.transform);
    expect(Number(scale?.[1]) * base.width).toBeCloseTo(frame.width, 6);
  });
});

describe("spread type", () => {
  // Imported lazily to keep this file about the picture first.
  it("spreads a short line wider the more words it has, to a limit", async () => {
    const { spreadMeasure } = await import("../src/text/SpreadLine.js");
    const spread = { base: 0.4, perWord: 0.07, max: 0.86, maxWords: 9 };
    expect(spreadMeasure(spread, 4)).toBeCloseTo(0.68, 6);
    expect(spreadMeasure(spread, 7)).toBeCloseTo(0.86, 6);
    expect(spreadMeasure(spread, 9)).toBeCloseTo(0.86, 6);
    // Too long to spread, or a single word: set normally.
    expect(spreadMeasure(spread, 10)).toBeNull();
    expect(spreadMeasure(spread, 1)).toBeNull();
    expect(spreadMeasure(null, 4)).toBeNull();
  });

  it("treats a zero-length fade as a cut", async () => {
    const { ramp } = await import("../src/text/SpreadLine.js");
    expect(ramp(99, 100, 0)).toBe(0);
    expect(ramp(100, 100, 0)).toBe(1);
    expect(ramp(150, 100, 100)).toBeCloseTo(0.5, 6);
  });
});

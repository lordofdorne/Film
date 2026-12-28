import { describe, expect, it } from "vitest";

import { framingLadder, planCoverage, type CoverageInput, type PlannedShot } from "../src/coverage.js";

const LADDER_1080 = { normal: [1, 1.08], tightest: 1.15, sideSlack: true };

const base: CoverageInput = {
  durationMs: 20_000,
  joins: [],
  sentenceEnds: [],
  inserts: [],
  emphasis: [],
  ladder: LADDER_1080,
  subjectFirstMs: 2_000,
  subjectLastMs: 2_000,
};

/** Every shot starts where the last ended, and they fill the answer exactly. */
const expectContiguous = (shots: readonly PlannedShot[], durationMs: number): void => {
  let at = 0;
  for (const s of shots) {
    expect(s.startMs).toBe(at);
    expect(s.durationMs).toBeGreaterThan(0);
    at += s.durationMs;
  }
  expect(at).toBe(durationMs);
};

const subjects = (shots: readonly PlannedShot[]) =>
  shots.filter((s): s is Extract<PlannedShot, { kind: "subject" }> => s.kind === "subject");

describe("hiding trims on one phone", () => {
  it("lays the insert over the trim rather than where it would otherwise go", () => {
    const plan = planCoverage({
      ...base,
      joins: [{ atMs: 12_000, sentence: true }],
      inserts: [{ id: "broll", durationMs: 3_000, minMs: 2_000 }],
    });
    expectContiguous(plan.shots, 20_000);
    const insert = plan.shots.find((s) => s.kind === "insert");
    expect(insert).toBeDefined();
    expect(insert!.startMs).toBeLessThan(12_000 - 300);
    expect(insert!.startMs + insert!.durationMs).toBeGreaterThan(12_000 + 300);
    expect(plan.covered).toBe(1);
    expect(plan.reframed + plan.jumpCuts).toBe(0);
  });

  it("leaves cover on screen for 300ms on both sides of every trim it hides", () => {
    const plan = planCoverage({
      ...base,
      joins: [{ atMs: 8_000, sentence: true }, { atMs: 9_400, sentence: false }],
      inserts: [{ id: "photo", durationMs: 3_000, minMs: 3_000 }],
    });
    expectContiguous(plan.shots, base.durationMs);
    const photo = plan.shots.find((s) => s.kind === "insert")!;
    expect(plan.covered).toBe(2);
    expect(photo.startMs).toBeLessThanOrEqual(7_700);
    expect(photo.startMs + photo.durationMs).toBeGreaterThanOrEqual(9_700);
  });

  it("changes framing at a trim nothing covers", () => {
    const plan = planCoverage({ ...base, joins: [{ atMs: 7_000, sentence: true }] });
    expectContiguous(plan.shots, 20_000);
    const [a, b] = subjects(plan.shots);
    expect(a!.startMs + a!.durationMs).toBe(7_000);
    expect([a!.scale, a!.offsetX]).not.toEqual([b!.scale, b!.offsetX]);
    expect(plan.reframed).toBe(1);
    expect(plan.jumpCuts).toBe(0);
  });

  it("uses one insert for one trim and reframes the next", () => {
    const plan = planCoverage({
      ...base,
      durationMs: 30_000,
      joins: [
        { atMs: 8_000, sentence: true },
        { atMs: 20_000, sentence: true },
      ],
      inserts: [{ id: "photo", durationMs: 3_000, minMs: 2_000 }],
    });
    expectContiguous(plan.shots, 30_000);
    expect(plan.covered).toBe(1);
    expect(plan.reframed).toBe(1);
  });

  it("falls back to a jump cut only when the take cannot be reframed, and says when it is not on a sentence", () => {
    const flat = { normal: [1], tightest: 1, sideSlack: false };
    const ok = planCoverage({ ...base, ladder: flat, joins: [{ atMs: 7_000, sentence: true }] });
    expect(ok.jumpCuts).toBe(1);
    expect(ok.notes.filter((n) => n.includes("jump"))).toEqual([]);
    const bad = planCoverage({ ...base, ladder: flat, joins: [{ atMs: 7_000, sentence: false }] });
    expect(bad.notes.join(" ")).toMatch(/mid-sentence/);
  });

  it("still places an insert nobody's trim needed, early in the answer as before", () => {
    const plan = planCoverage({ ...base, inserts: [{ id: "broll", durationMs: 4_000, minMs: 2_000 }] });
    const insert = plan.shots.find((s) => s.kind === "insert");
    expect(insert?.startMs).toBe(8_400);
    expect(plan.unplaced).toEqual([]);
  });

  it("keeps the subject on screen first and last", () => {
    const plan = planCoverage({
      ...base,
      joins: [{ atMs: 1_000, sentence: true }],
      inserts: [{ id: "broll", durationMs: 3_000, minMs: 2_000 }],
    });
    const insert = plan.shots.find((s) => s.kind === "insert");
    expect(insert!.startMs).toBeGreaterThanOrEqual(2_000);
  });
});

describe("rule 6: no framing held over 8 s", () => {
  it("breaks a long stretch at the sentence end nearest its middle", () => {
    const plan = planCoverage({ ...base, sentenceEnds: [3_100, 9_800, 16_000] });
    expectContiguous(plan.shots, 20_000);
    for (const s of subjects(plan.shots)) expect(s.durationMs).toBeLessThanOrEqual(8_000);
    // Every change of framing falls on one of the sentence ends.
    const changes = subjects(plan.shots).slice(1).map((s) => s.startMs);
    for (const at of changes) expect([3_100, 9_800, 16_000].map((x) => Math.round(x / 100) * 100)).toContain(at);
  });

  it("says so when there is no sentence end to break on", () => {
    const plan = planCoverage(base);
    expect(plan.notes.join(" ")).toMatch(/no sentence end/);
  });
});

describe("the tightest framing is for emphasis", () => {
  it("is used for the highlight and nowhere else", () => {
    const plan = planCoverage({
      ...base,
      joins: [{ atMs: 5_000, sentence: true }, { atMs: 15_000, sentence: true }],
      emphasis: [{ startMs: 9_000, endMs: 12_000 }],
    });
    for (const s of subjects(plan.shots)) {
      expect(s.scale === 1.15).toBe(s.emphasis);
    }
    expect(subjects(plan.shots).filter((s) => s.emphasis)).toHaveLength(1);
  });

  it("does not flash back to a wide shot between close highlights", () => {
    const plan = planCoverage({
      ...base,
      emphasis: [{ startMs: 4_000, endMs: 7_000 }, { startMs: 7_200, endMs: 10_000 }],
    });
    expectContiguous(plan.shots, base.durationMs);
    expect(subjects(plan.shots).every((s) => s.durationMs >= 1_500)).toBe(true);
    expect(subjects(plan.shots).filter((s) => s.emphasis)).toHaveLength(1);
  });

  it("moves the subject away from a side bar", () => {
    const plan = planCoverage({ ...base, emphasis: [{ startMs: 9_000, endMs: 12_000, barSide: "right" }] });
    const shot = subjects(plan.shots).find((s) => s.emphasis);
    // The crop sits to the right, so the subject (centred in the take) sits left of frame.
    expect(shot!.offsetX).toBeGreaterThan(0);
  });

  it("never lays an insert over a highlight", () => {
    const plan = planCoverage({
      ...base,
      joins: [{ atMs: 10_000, sentence: true }],
      emphasis: [{ startMs: 9_000, endMs: 12_000 }],
      inserts: [{ id: "broll", durationMs: 3_000, minMs: 2_000 }],
    });
    const insert = plan.shots.find((s) => s.kind === "insert");
    if (insert !== undefined) {
      expect(insert.startMs + insert.durationMs <= 9_000 || insert.startMs >= 12_000).toBe(true);
    }
  });
});

describe("the framing ladder a take can carry", () => {
  const allowed = [1, 1.06, 1.08, 1.1, 1.15, 1.25, 1.5];
  const out = { width: 1440, height: 1080 };

  it("1080p: alternates 1 and 1.08, keeps 1.15 for emphasis", () => {
    expect(framingLadder(allowed, 1.15, { width: 1920, height: 1080 }, out)).toEqual({
      normal: [1, 1.08],
      tightest: 1.15,
      sideSlack: true,
    });
  });

  it("4K: alternates 1 and 1.25, keeps 1.5 for emphasis", () => {
    const ladder = framingLadder(allowed, 1.15, { width: 3840, height: 2160 }, out);
    expect(ladder.normal).toEqual([1, 1.25]);
    expect(ladder.tightest).toBe(1.5);
  });

  it("a small take cannot punch in at all", () => {
    const ladder = framingLadder(allowed, 1.15, { width: 1280, height: 720 }, out);
    expect(ladder).toEqual({ normal: [1], tightest: 1, sideSlack: true });
  });
});

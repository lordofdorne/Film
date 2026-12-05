import type { WordCaption } from "@film/edl";
import { describe, expect, it } from "vitest";

import { findQuote, pickHighlight, pickKeyLines, sentencesOf } from "../src/lines.js";

/** Words 300 ms apart, each 250 ms long, as a transcript would time them. */
const timed = (text: string): WordCaption[] =>
  text.split(/\s+/).map((w, i) => ({ text: w, startMs: i * 300, endMs: i * 300 + 250 }));

// A made-up answer: never a real person's words (the repo is public).
const ANSWER = timed(
  "Well, um, I think about that a lot. Be patient with people. " +
    "We used to go down to the river on Sundays, all of us, and swim until dark. " +
    "Family is everything. Work hard and be kind.",
);

describe("sentencesOf", () => {
  it("splits on sentence ends and keeps an unfinished last sentence", () => {
    expect(sentencesOf(timed("One two. Three four"))).toEqual([
      { startWord: 0, endWord: 1 },
      { startWord: 2, endWord: 3 },
    ]);
  });
});

describe("pickKeyLines", () => {
  it("covers about the share asked for, in order, never sharing words", () => {
    const lines = pickKeyLines(ANSWER, 0.33);
    const ms = lines.reduce(
      (sum, l) => sum + ((ANSWER[l.endWord]?.endMs ?? 0) - (ANSWER[l.startWord]?.startMs ?? 0)),
      0,
    );
    const speech = (ANSWER.at(-1)?.endMs ?? 0) - (ANSWER[0]?.startMs ?? 0);
    expect(ms / speech).toBeGreaterThanOrEqual(0.25);
    expect(ms / speech).toBeLessThan(0.6);
    for (let i = 1; i < lines.length; i += 1) {
      expect(lines[i]?.startWord).toBeGreaterThan(lines[i - 1]?.endWord ?? -1);
    }
  });

  it("prefers the weighty line over the filler", () => {
    const lines = pickKeyLines(ANSWER, 0.1);
    const text = lines.map((l) => ANSWER.slice(l.startWord, l.endWord + 1).map((w) => w.text).join(" "));
    expect(text.join(" | ")).toMatch(/Family is everything|kind|patient/);
    expect(text.join(" | ")).not.toMatch(/um/);
  });

  it("leaves out words a highlight shows", () => {
    const avoid = [{ startWord: 0, endWord: ANSWER.length - 1 }];
    expect(pickKeyLines(ANSWER, 0.33, avoid)).toEqual([]);
  });
});

describe("pickHighlight", () => {
  const segmentMs = (ANSWER.at(-1)?.endMs ?? 0) + 1000;

  it("lifts one weighty word for the one-word treatment", () => {
    const h = pickHighlight(ANSWER, segmentMs, "word");
    expect(h?.startWord).toBe(h?.endWord);
    expect(["patient", "Family", "everything.", "kind."]).toContain(ANSWER[h?.startWord ?? 0]?.text);
  });

  it("keeps a reveal on screen from its first word until past its last", () => {
    for (const treatment of ["build", "sideBarLetters"] as const) {
      const h = pickHighlight(ANSWER, segmentMs, treatment);
      expect(h).toBeDefined();
      if (h === undefined) continue;
      expect(ANSWER[h.startWord]?.startMs).toBeGreaterThanOrEqual(h.startMs);
      expect(ANSWER[h.endWord]?.startMs).toBeLessThan(h.startMs + h.durationMs);
      expect(h.durationMs).toBeGreaterThanOrEqual(800);
      expect(h.durationMs).toBeLessThanOrEqual(5000);
    }
  });

  it("fits a caps band's line in its width", () => {
    const h = pickHighlight(ANSWER, segmentMs, "capsBand");
    const text = ANSWER.slice(h?.startWord ?? 0, (h?.endWord ?? 0) + 1).map((w) => w.text).join(" ");
    expect(text.length).toBeLessThanOrEqual(32);
  });

  it("never runs past its segment, and skips words already taken", () => {
    const h = pickHighlight(ANSWER, segmentMs, "sideBar", [{ startWord: 0, endWord: ANSWER.length - 4 }]);
    if (h !== undefined) {
      expect(h.startWord).toBeGreaterThan(ANSWER.length - 4);
      expect(h.startMs + h.durationMs).toBeLessThanOrEqual(segmentMs);
    }
  });
});

describe("a model's picks (Block 5b)", () => {
  const words = (r: { startWord: number; endWord: number } | undefined) =>
    r === undefined ? "" : ANSWER.slice(r.startWord, r.endWord + 1).map((w) => w.text).join(" ");

  it("finds a quote whatever its case and punctuation", () => {
    expect(words(findQuote(ANSWER, "be patient with people"))).toBe("Be patient with people.");
    expect(words(findQuote(ANSWER, "Family is everything!"))).toBe("Family is everything.");
    expect(findQuote(ANSWER, "words nobody said")).toBeUndefined();
    expect(findQuote(ANSWER, "")).toBeUndefined();
  });

  it("takes a chosen line over the rules' own", () => {
    const chosen = findQuote(ANSWER, "Be patient with people.");
    if (chosen === undefined) throw new Error("not found");
    const h = pickHighlight(ANSWER, 20_000, "build", [], [chosen]);
    expect(words(h)).toBe("Be patient with people.");
  });

  it("cuts a chosen line too long for the treatment to where it lands", () => {
    const chosen = findQuote(ANSWER, "We used to go down to the river on Sundays");
    if (chosen === undefined) throw new Error("not found");
    const h = pickHighlight(ANSWER, 20_000, "sideBar", [], [chosen]);
    expect(words(h)).toBe("to the river on Sundays,");
  });

  it("falls back to the rules when no chosen line fits", () => {
    const chosen = findQuote(ANSWER, "Be patient with people.");
    if (chosen === undefined) throw new Error("not found");
    // The chosen words are already taken by another highlight.
    const h = pickHighlight(ANSWER, 20_000, "build", [chosen], [chosen]);
    expect(h).toBeDefined();
    expect(words(h)).not.toContain("patient");
  });

  it("captions the chosen lines first, within the share", () => {
    const chosen = findQuote(ANSWER, "Work hard and be kind.");
    if (chosen === undefined) throw new Error("not found");
    const lines = pickKeyLines(ANSWER, 0.33, [], [chosen]);
    expect(lines).toContainEqual(chosen);
  });
});

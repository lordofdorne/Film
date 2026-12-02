import { describe, expect, it } from "vitest";

import { findAsk } from "../src/ask.js";
import type { TimedWord } from "../src/material.js";

/** Words at 400 ms each, with an optional pause before word `pauseBefore`. */
const take = (text: string, pauseBefore?: number, startMs = 300): TimedWord[] => {
  let at = startMs;
  return text.split(" ").map((t, i) => {
    if (i === pauseBefore) at += 900;
    const w = { text: t, startMs: at, endMs: at + 350 };
    at += 400;
    return w;
  });
};

const QUESTION = "What is the greatest lesson life has taught you?";

describe("finding the ask in a take somebody else asked", () => {
  it("finds the question asked as written, ending at its question mark", () => {
    const words = take("What is the greatest lesson life has taught you? Well, I think it is patience.", 9);
    const ask = findAsk(words, QUESTION);
    expect(ask?.words.map((w) => w.text).join(" ")).toBe("What is the greatest lesson life has taught you?");
    expect(ask?.answerStartMs).toBe(words[9]?.startMs);
  });

  it("finds a paraphrase that ends in a pause instead", () => {
    const words = take("So Gran what's the greatest lesson you've learned in life Oh goodness", 10);
    const ask = findAsk(words, QUESTION);
    expect(ask?.words.at(-1)?.text).toBe("life");
  });

  it("finds nothing when the take starts with the answer", () => {
    const words = take("I suppose the biggest thing is that you have to keep going no matter what");
    expect(findAsk(words, QUESTION)).toBeUndefined();
  });

  it("finds nothing when the take starts late", () => {
    const words = take("What is the greatest lesson life has taught you? Patience.", 9, 6_000);
    expect(findAsk(words, QUESTION)).toBeUndefined();
  });

  it("ignores names to fill in", () => {
    const words = take("What does family mean to you? Everything.", 6);
    expect(findAsk(words, "What does family mean to you, {displayName}?")?.words).toHaveLength(6);
  });
});

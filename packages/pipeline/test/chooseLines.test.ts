import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { chooseLines, isQuoted, keepQuoted, LINES_MODEL } from "../src/select/chooseLines.js";

// A made-up answer: never a real person's words (the repo is public).
const SPOKEN =
  "Well, um, I think about that a lot. Be patient with people. " +
  "We used to swim in the river on Sundays. Family is everything. Work hard and be kind.";

/** A client that answers the way the API would, without calling it. */
const fake = (answer: Partial<{ stop_reason: string; parsed_output: unknown }> | Error) => {
  const seen: unknown[] = [];
  const client = {
    messages: {
      parse: async (body: unknown) => {
        seen.push(body);
        if (answer instanceof Error) throw answer;
        return { stop_reason: "end_turn", parsed_output: null, ...answer };
      },
    },
  } as unknown as Anthropic;
  return { client, seen };
};

describe("isQuoted", () => {
  it("matches word for word, ignoring case and punctuation", () => {
    expect(isQuoted("be patient with people", SPOKEN)).toBe(true);
    expect(isQuoted("Family is everything!", SPOKEN)).toBe(true);
    // Stitched from two places, or tidied in the middle: not what was said.
    expect(isQuoted("patient with everything", SPOKEN)).toBe(false);
    expect(isQuoted("", SPOKEN)).toBe(false);
  });
});

describe("keepQuoted", () => {
  it("drops what was never said, and a 'word' that is not one word", () => {
    const lines = keepQuoted(
      { highlights: ["Be patient with people.", "Love conquers all."], word: "Sundays and", keyLines: ["Work hard and be kind."] },
      SPOKEN,
    );
    expect(lines).toEqual({ highlights: ["Be patient with people."], keyLines: ["Work hard and be kind."] });
  });
});

describe("chooseLines", () => {
  it("asks the cheap model with the question and the words, and keeps what was said", async () => {
    const { client, seen } = fake({
      parsed_output: { highlights: ["Family is everything.", "made up"], word: "river", keyLines: ["Be patient with people."] },
    });
    const result = await chooseLines({ question: "What matters most?", spoken: SPOKEN }, { client });
    expect(result).toEqual({
      ok: true,
      lines: { highlights: ["Family is everything."], word: "river", keyLines: ["Be patient with people."] },
      dropped: 1,
    });
    const body = seen[0] as { model: string; messages: { content: string }[] };
    expect(body.model).toBe(LINES_MODEL);
    expect(body.messages[0]?.content).toContain("What matters most?");
    expect(body.messages[0]?.content).toContain(SPOKEN);
  });

  it("never throws: a refusal, an empty answer or an error is a reason for the log", async () => {
    const input = { question: "Q", spoken: SPOKEN };
    expect(await chooseLines(input, { client: fake({ stop_reason: "refusal" }).client })).toEqual({
      ok: false,
      reason: "the model declined",
    });
    expect((await chooseLines(input, { client: fake({}).client })).ok).toBe(false);
    expect(await chooseLines(input, { client: fake(new Error("socket hang up")).client })).toEqual({
      ok: false,
      reason: "socket hang up",
    });
  });
});

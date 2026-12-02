import { describe, expect, it } from "vitest";

import { getTemplate } from "@film/templates";

import { editLifeAdvice } from "../src/life-advice/edit.js";
import type { ComposeInput, IngestedAnswer, TimedWord } from "../src/material.js";
import { questionTextOf } from "../src/toolkit.js";
import { talk } from "./talk.js";
import { validate } from "./validate.js";

/**
 * Block 4: the film one self-filmed phone can make (reference spec §12).
 * Trims hidden by cover first, then a framing change; the tightest framing
 * kept for emphasis; the ask heard when somebody asked; the candid open and
 * the keepsake heard; the music in at the title.
 */
const template = getTemplate("life-advice", 1);
const QUESTION_IDS = template.questions.map((q) => q.id);

/** The asker's words at the start of a take, then `gapMs`, then the answer. */
const askedTake = (questionId: string, gapMs: number, sentences = 8): IngestedAnswer => {
  const question = questionTextOf(template, questionId).replace(/\{[^}]*\}/g, "you").split(/\s+/);
  const ask: TimedWord[] = question.map((text, i) => ({ text, startMs: 400 + i * 300, endMs: 400 + i * 300 + 260 }));
  const askEnd = ask[ask.length - 1]?.endMs ?? 0;
  const answer = talk(sentences, { startMs: askEnd + gapMs });
  const words = [...ask, ...answer.words];
  return {
    questionId,
    assetId: `asset-${questionId}`,
    durationMs: answer.durationMs,
    runs: [{ startMs: 400, endMs: askEnd }, ...answer.runs],
    spoken: words.map((w) => w.text).join(" "),
    words,
  };
};

const film = (answers: IngestedAnswer[], extra: Partial<ComposeInput> = {}): ComposeInput => {
  const photoSlots = ["photo_early", "photo_personality", "photo_group", "keepsake"];
  const clipSlots = ["video_personality", "video_group", "video_environment"];
  return {
    projectId: "11111111-1111-4111-8111-111111111111",
    template,
    answers,
    stills: photoSlots.map((slotId) => ({ assetId: `still-${slotId}`, slotId })),
    brollAssetIds: Object.fromEntries(clipSlots.map((s) => [s, `broll-${s}`])),
    assetDurationMs: {
      ...Object.fromEntries(answers.map((a) => [a.assetId, a.durationMs] as const)),
      ...Object.fromEntries(clipSlots.map((s) => [`broll-${s}`, 40_000] as const)),
    },
    track: { id: "temp", beatGridMs: Array.from({ length: 200 }, (_, i) => i * 2000), cues: { titleMs: 12_000 } },
    promptQuestionIds: QUESTION_IDS,
    ...extra,
  };
};

const expectValid = (input: ComposeInput) => {
  const { edl, notes } = editLifeAdvice(input);
  const result = validate({ ...input, template }, edl);
  if (!result.ok) throw new Error(JSON.stringify(result.errors.slice(0, 3), null, 1));
  return { edl, notes, warnings: result.warnings };
};

describe("when somebody asked the questions", () => {
  const asked = film(QUESTION_IDS.map((q) => askedTake(q, 700)), { interviewer: "asking" });

  it("is a film the validator accepts", () => {
    expectValid(asked);
  });

  it("opens cold on the answer, not on the asker", () => {
    const { edl } = expectValid(asked);
    const cold = edl.speechSegments.find((s) => s.id === "s_cold_open");
    const firstAskWord = questionTextOf(template, "greatest_lesson").split(/\s+/)[0];
    expect(cold?.captions[0]?.text).not.toBe(firstAskWord);
  });

  it("hears each ask from the take it was asked in, instead of a card", () => {
    const { edl } = expectValid(asked);
    const heard = edl.promptSegments.filter((p) => p.mode === "live-interviewer");
    expect(heard.length).toBeGreaterThanOrEqual(QUESTION_IDS.length - 1);
    for (const p of heard) {
      expect(p.assetId).toBe(`asset-${p.questionId}`);
    }
    const cards = edl.visualSegments.filter((v) => v.kind === "black" && v.textKey?.startsWith("question:"));
    expect(cards).toHaveLength(0);
  });

  it("keeps the ask out of the answer's own words", () => {
    const { edl } = expectValid(asked);
    // The cold open plays part of the greatest lesson before its question, on purpose.
    for (const s of edl.speechSegments.filter((x) => x.id !== "s_cold_open")) {
      const prompt = edl.promptSegments.find((p) => p.questionId === s.questionId);
      if (prompt === undefined) continue;
      expect(s.startMs).toBeGreaterThanOrEqual(prompt.startMs + prompt.durationMs);
    }
  });

  it("still makes a film when the asker runs straight into the answer", () => {
    const tight = film(QUESTION_IDS.map((q) => askedTake(q, 60)), { interviewer: "asking" });
    const { edl } = expectValid(tight);
    expect(edl.promptSegments.length).toBeGreaterThan(0);
  });

  it("shows the question on screen when nobody asked", () => {
    const alone = film(QUESTION_IDS.map((q) => askedTake(q, 700)));
    const { edl } = expectValid(alone);
    expect(edl.promptSegments).toHaveLength(0);
  });
});

describe("trims, framing and sound", () => {
  const long = film(
    QUESTION_IDS.map((q) => {
      const t = talk(20);
      return { questionId: q, assetId: `asset-${q}`, durationMs: t.durationMs, runs: t.runs, spoken: t.text, words: t.words };
    }),
  );

  it("never shows a trim as a jump cut while a framing change could hide it", () => {
    const { notes } = expectValid(long);
    expect(notes.some((n) => /[1-9]\d* jump cut/.test(n))).toBe(false);
    expect(notes.some((n) => /covered/.test(n))).toBe(true);
  });

  it("holds no framing past 8 s while somebody talks", () => {
    const { edl } = expectValid(long);
    for (const v of edl.visualSegments) {
      if (v.kind === "interview" && v.id !== "v_cold_open") expect(v.durationMs, v.id).toBeLessThanOrEqual(8_000);
    }
  });

  it("punches a 1080p take in no further than it can carry", () => {
    const { edl, warnings } = expectValid(long);
    expect(warnings.map((w) => w.code)).not.toContain("INTERVIEW_UPSCALED");
    const scales = new Set(edl.visualSegments.flatMap((v) => (v.kind === "interview" ? [v.scale] : [])));
    expect([...scales].every((s) => s <= 1.15)).toBe(true);
  });

  it("uses the room a 4K take gives", () => {
    const fourK = {
      ...long,
      assetSize: Object.fromEntries(long.answers.map((a) => [a.assetId, { width: 3840, height: 2160 }] as const)),
    };
    const { edl } = expectValid(fourK);
    const scales = new Set(edl.visualSegments.flatMap((v) => (v.kind === "interview" ? [v.scale] : [])));
    expect(scales.has(1.25)).toBe(true);
  });

  it("lets the candid open be heard, and brings the music in at the title", () => {
    const { edl } = expectValid(long);
    const open = edl.visualSegments.find((v) => v.id === "v_open");
    expect(open?.kind === "broll" && open.sound !== undefined).toBe(true);
    const title = edl.visualSegments.find((v) => v.id === "v_main_title");
    expect(edl.audio.musicInMs).toBe(title?.startMs);
  });

  it("lets the keepsake be heard when it is a clip", () => {
    const withClip = {
      ...long,
      stills: long.stills.filter((s) => s.slotId !== "keepsake"),
      brollAssetIds: { ...long.brollAssetIds, keepsake: "broll-keepsake" },
      assetDurationMs: { ...long.assetDurationMs, "broll-keepsake": 20_000 },
    };
    const { edl } = expectValid(withClip);
    const keepsake = edl.visualSegments.find((v) => v.id === "v_keepsake");
    expect(keepsake?.kind === "broll" && keepsake.sound !== undefined).toBe(true);
  });
});

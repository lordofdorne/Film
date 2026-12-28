import { readFile, writeFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { getFormat } from "@film/formats";
import { getTemplate, questionCardIds, resolveAllText, type SubjectData } from "@film/templates";

import { editorFor, fittedAnswers, reviewCut, type ComposeInput } from "../src/index.js";
import type { IngestedAnswer } from "../src/material.js";
import { talk } from "./talk.js";
import { validate } from "./validate.js";

/**
 * The life-advice@2 editor: the reference film's shape (spec §11, rules 1-12),
 * checked rule by rule on films made from test talk — never anybody's words.
 */
const template = getTemplate("life-advice", 2);

/** How many sentences each answer runs to: a film of about the reference's length. */
const SENTENCES: Record<string, number> = {
  identity: 3,
  longevity: 10,
  greatest_lesson: 10,
  advice_for_young_people: 12,
  meaning_of_group: 22,
  bonus_interviewer: 3,
};

/**
 * Who the test films are of. The bonus's wording names the interviewer, so a
 * film whose details have no interviewer's name has no words for it, and
 * compose leaves it off the list of questions that may be shown.
 */
const NAMED: SubjectData = {
  subjectName: "Test Subject",
  displayName: "Nan",
  age: 90,
  relationshipLabel: "grandmother",
  interviewerName: "Sam",
  interviewerRelationship: "grandson",
};
const UNNAMED: SubjectData = { subjectName: "Test Subject", displayName: "Nan", age: 90, relationshipLabel: "grandmother" };

type Options = {
  /** The person's details; the interviewer's name decides whether the bonus can be worded. */
  readonly subject?: SubjectData;
  readonly keepsake?: "clip" | "photo" | "none";
  readonly bonus?: boolean;
  readonly moreFamily?: boolean;
  /** How long each take is quiet before its first word. */
  readonly quietMs?: number;
};

const film = ({ subject = NAMED, keepsake = "clip", bonus = true, moreFamily = true, quietMs = 4_000 }: Options = {}): ComposeInput => {
  const questions = Object.keys(SENTENCES).filter((q) => bonus || q !== "bonus_interviewer");
  const answers = questions.map((q) => {
    const t = talk(SENTENCES[q] ?? 3, { startMs: quietMs });
    return { questionId: q, assetId: `asset-${q}`, durationMs: t.durationMs, runs: t.runs, spoken: t.text, words: t.words };
  });
  const clips: Record<string, string> = {
    video_candid: "broll-candid",
    video_family: "broll-family",
    ...(moreFamily ? { video_family_more: "broll-family-more" } : {}),
    ...(keepsake === "clip" ? { keepsake: "broll-keepsake" } : {}),
  };
  return {
    projectId: "22222222-2222-4222-8222-222222222222",
    template,
    answers,
    stills: [
      { assetId: "still-early", slotId: "photo_early" },
      { assetId: "still-group", slotId: "photo_group" },
      ...(keepsake === "photo" ? [{ assetId: "still-keepsake", slotId: "keepsake" }] : []),
    ],
    brollAssetIds: clips,
    assetDurationMs: {
      ...Object.fromEntries(answers.map((a) => [a.assetId, a.durationMs] as const)),
      "broll-candid": 20_000,
      "broll-family": 70_000,
      "broll-family-more": 40_000,
      "broll-keepsake": 15_000,
    },
    track: { id: "temp", beatGridMs: Array.from({ length: 200 }, (_, i) => i * 2000), cues: { titleMs: 12_000 } },
    // What compose passes: the questions whose words resolve for this person.
    promptQuestionIds: questionCardIds(template, subject),
  };
};

/** Every text key the cut asks the renderer to draw, which must all resolve. */
const unresolvedKeys = (subject: SubjectData, input: ComposeInput): string[] => {
  const resolved = resolveAllText(template, subject, getFormat(template.defaultFormatId));
  if (!resolved.ok) throw new Error(resolved.failures.join("; "));
  const { edl } = cut(input);
  return edl.visualSegments
    .flatMap((v) => [("textKey" in v ? v.textKey : undefined), v.overlayTextKey])
    .filter((k): k is string => k !== undefined && !(k in resolved.text));
};

const cut = (input: ComposeInput) => editorFor(template).edit(input);

/**
 * The same film with somebody asking: each take opens on the question, asked
 * as written, then a breath, then the answer.
 */
const asked = (input: ComposeInput): ComposeInput => ({
  ...input,
  interviewer: "asking",
  answers: input.answers.map((a): IngestedAnswer => {
    const spec = template.questions.find((q) => q.id === a.questionId)?.text;
    const question = (typeof spec === "string" ? spec : (spec?.default ?? "")).replace(/\{\{[^}]+\}\}/g, "you");
    const askWords = question.split(" ").map((text, i) => ({ text, startMs: 300 + i * 350, endMs: 300 + i * 350 + 300 }));
    const askEnd = (askWords.at(-1)?.endMs ?? 0) + 20;
    const words = [...askWords, ...(a.words ?? [])];
    return {
      ...a,
      runs: [{ startMs: 300, endMs: askEnd }, ...a.runs],
      words,
      spoken: words.map((w) => w.text).join(" "),
    };
  }),
});

describe("life-advice@2", () => {
  const input = film();
  const { edl, notes } = cut(input);
  const body = edl.visualSegments.filter((v) => v.startMs < (edl.visualSegments.find((x) => x.id === "v_keepsake")?.startMs ?? 0));

  it("is a film the validator accepts", () => {
    const result = validate({ ...input, template }, edl);
    if (!result.ok) throw new Error(JSON.stringify(result.errors.slice(0, 3), null, 1));
    expect(result.ok).toBe(true);
  });

  it("runs about as long as the reference (rule 1)", () => {
    expect(edl.totalDurationMs).toBeGreaterThan(190_000);
    expect(edl.totalDurationMs).toBeLessThan(250_000);
  });

  it("opens on the candid clip with its sound, then the title on black, carried (rules 2-3)", () => {
    const [open, titleCard, next] = edl.visualSegments;
    expect(open?.kind === "broll" && open.sound !== undefined && open.slotId === "video_candid").toBe(true);
    expect(open?.durationMs).toBeGreaterThanOrEqual(6_000);
    expect(titleCard?.kind === "title" && titleCard.reveal === "finalWord" && (titleCard.carryMs ?? 0) > 0).toBe(true);
    expect(next?.transitionIn.type).toBe("fade");
    expect(edl.audio.musicInMs).toBe(titleCard?.startMs);
  });

  it("puts at most two question cards on black in the body (rule 4)", () => {
    const cards = body.filter((v) => v.kind === "black" && v.textKey?.startsWith("question") === true);
    expect(cards.length).toBeLessThanOrEqual(2);
    expect(cards.length).toBeGreaterThanOrEqual(1);
    // The others are on screen over the picture, one of them in a dip.
    expect(edl.promptSegments.filter((p) => p.mode === "text-only").length).toBe(3);
    expect(edl.promptSegments.some((p) => p.dim === true)).toBe(true);
  });

  it("never crossfades; out of black is a fade-up of 0.4-2 s (rule 5)", () => {
    expect(edl.visualSegments.filter((v) => v.transitionIn.type === "crossfade")).toEqual([]);
    for (const v of edl.visualSegments.filter((x) => x.transitionIn.type === "fade")) {
      expect(v.transitionIn.durationMs).toBeGreaterThanOrEqual(400);
      expect(v.transitionIn.durationMs).toBeLessThanOrEqual(2_000);
    }
  });

  it("carries 4-6 highlights, each a different treatment (rule 7)", () => {
    const highlights = edl.speechSegments.flatMap((s) => s.highlights ?? []);
    expect(highlights.length).toBeGreaterThanOrEqual(4);
    expect(highlights.length).toBeLessThanOrEqual(6);
    expect(new Set(highlights.map((h) => h.treatment)).size).toBe(highlights.length);
  });

  it("captions about a third of the answers' speech (rule 8)", () => {
    const answers = edl.speechSegments.filter((s) => s.questionId !== "identity");
    const spoken = answers.reduce((t, s) => t + s.durationMs, 0);
    const captioned = answers.reduce(
      (t, s) =>
        t + (s.keyLines ?? []).reduce((u, l) => u + ((s.captions[l.endWord]?.endMs ?? 0) - (s.captions[l.startWord]?.startMs ?? 0)), 0),
      0,
    );
    expect(captioned / spoken).toBeGreaterThan(0.2);
    expect(captioned / spoken).toBeLessThan(0.5);
  });

  it("cuts 8-12 inserts of 2-4 s from the gathering, none twice, all under speech (rule 9)", () => {
    const inserts = edl.visualSegments.filter(
      (v) => v.kind === "broll" && (v.slotId === "video_family" || v.slotId === "video_family_more"),
    );
    expect(inserts.length).toBeGreaterThanOrEqual(8);
    expect(inserts.length).toBeLessThanOrEqual(12);
    const windows = new Set(inserts.map((v) => (v.kind === "broll" ? `${v.assetId}@${String(v.sourceInMs)}` : "")));
    expect(windows.size).toBe(inserts.length);
    for (const v of inserts) {
      expect(v.durationMs).toBeGreaterThanOrEqual(2_000);
      expect(v.durationMs).toBeLessThanOrEqual(4_000);
      // Somebody is talking as it comes in and as it goes out.
      const talking = (ms: number) => edl.speechSegments.some((s) => s.startMs <= ms && s.startMs + s.durationMs >= ms);
      expect(talking(v.startMs) && talking(v.startMs + v.durationMs), v.id).toBe(true);
    }
  });

  it("cuts the early photo in with its glow, no flicker, under the name and age", () => {
    const photo = edl.visualSegments.find((v) => v.kind === "photo" && v.slotId === "photo_early");
    expect(photo?.transitionIn.type).toBe("cut");
    expect(photo?.kind === "photo" && photo.glow).toBe(true);
    const overlays = edl.visualSegments.map((v) => v.overlayTextKey).filter((k) => k !== undefined);
    expect(overlays).toEqual(["opening", "identityName", "identityAge"]);
  });

  it("ends: keepsake heard, group photo, keepsake on black, end title, bonus, black, dedication, black (rules 11-12)", () => {
    const ids = edl.visualSegments.map((v) => v.id);
    const order = ["v_keepsake", "v_group_still", "v_callback", "v_end_title", "v_bonus_card", "v_bonus_ask", "v_black_pause", "v_dedication", "v_black_end"];
    const at = order.map((id) => ids.indexOf(id));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const keepsake = edl.visualSegments.find((v) => v.id === "v_keepsake");
    expect(keepsake?.kind === "broll" && keepsake.sound !== undefined).toBe(true);
    const callback = edl.visualSegments.find((v) => v.id === "v_callback");
    expect(callback?.kind === "photo" && callback.onBlack !== undefined && (callback.fadeOutMs ?? 0) > 0).toBe(true);
    expect(ids.at(-1)).toBe("v_black_end");
    const dedication = edl.visualSegments.find((v) => v.id === "v_dedication");
    expect(edl.audio.musicOutMs).toBe((dedication?.startMs ?? 0) + (dedication?.durationMs ?? 0));
  });

  it("says nothing went wrong that should not have", () => {
    expect(notes.filter((n) => /no line fits|no room for|jump cut at/.test(n))).toEqual([]);
  });
});

/**
 * The same film with a model's picks on every answer: lines quoted from the
 * test talk, one that was never said, and one too long for any treatment.
 */
const picked = (input: ComposeInput): ComposeInput => ({
  ...input,
  answers: input.answers.map((a) => ({
    ...a,
    lines: {
      highlights: ["Nobody ever left that kitchen hungry.", "words nobody ever said", "be kind while you do"],
      word: "kettle",
      keyLines: ["I missed the river more than I can say.", "Every job I ever had, I gave it everything."],
    },
  })),
});

const FILMS: Record<string, ComposeInput> = {
  everything: film(),
  "keepsake-photo": film({ keepsake: "photo" }),
  "no-keepsake-no-bonus": film({ keepsake: "none", bonus: false }),
  "one-family-clip": film({ moreFamily: false }),
  "talks-at-once": film({ quietMs: 600 }),
  asking: asked(film({ quietMs: 2_500 })),
  "lines-picked": picked(film()),
  "no-interviewer-name": film({ subject: UNNAMED }),
  "no-interviewer-name-asking": asked(film({ subject: UNNAMED, quietMs: 2_500 })),
};

describe("every life-advice@2 film", () => {
  it.each(Object.keys(FILMS))("%s is a film the validator accepts", (name) => {
    const input = FILMS[name];
    if (input === undefined) throw new Error(name);
    const { edl } = cut(input);
    const result = validate({ ...input, template }, edl);
    if (!result.ok) throw new Error(JSON.stringify(result.errors.slice(0, 3), null, 1));
    expect(result.ok).toBe(true);
  });

  it("puts the question on a card when the take starts talking at once", () => {
    const { edl, notes } = cut(FILMS["talks-at-once"] as ComposeInput);
    expect(edl.promptSegments.filter((p) => p.mode === "text-only")).toEqual([]);
    expect(notes.some((n) => n.includes("goes on a card"))).toBe(true);
  });

  it("only asks the renderer for words that resolve for the person", () => {
    expect(unresolvedKeys(NAMED, film())).toEqual([]);
    expect(unresolvedKeys(UNNAMED, film({ subject: UNNAMED }))).toEqual([]);
    expect(unresolvedKeys(UNNAMED, asked(film({ subject: UNNAMED, quietMs: 2_500 })))).toEqual([]);
  });

  /** How long a segment is alone on screen: until the next one starts to fade in over it. */
  const aloneMs = (edl: ReturnType<typeof cut>["edl"], id: string): number => {
    const i = edl.visualSegments.findIndex((v) => v.id === id);
    return (edl.visualSegments[i + 1]?.startMs ?? 0) - (edl.visualSegments[i]?.startMs ?? 0);
  };

  it("shows the bonus card and its question long enough to read, with or without an interviewer's name", () => {
    for (const subject of [NAMED, UNNAMED]) {
      const { edl } = cut(film({ subject }));
      expect(aloneMs(edl, "v_bonus_card")).toBeGreaterThanOrEqual(2_500);
      expect(aloneMs(edl, "v_bonus_ask")).toBeGreaterThanOrEqual(3_000);
    }
    const all = resolveAllText(template, UNNAMED, getFormat(template.defaultFormatId));
    expect(all.ok && all.text["question:bonus_interviewer"]).toBe("What do you think of the person making this film?");
  });

  it("holds the bonus card just as long when the film may not show the question", () => {
    const input = film();
    const { edl } = cut({ ...input, promptQuestionIds: input.promptQuestionIds.filter((q) => q !== "bonus_interviewer") });
    const ids = edl.visualSegments.map((v) => v.id);
    expect(ids).not.toContain("v_bonus_ask");
    expect(aloneMs(edl, "v_bonus_card")).toBeGreaterThanOrEqual(2_500);
    expect(edl.speechSegments.some((s) => s.questionId === "bonus_interviewer")).toBe(true);
    // The four questions still go on screen.
    const keys = edl.visualSegments.map((v) => ("textKey" in v ? v.textKey : undefined));
    expect(keys.filter((k) => k?.startsWith("question:")).length).toBeGreaterThan(0);
  });

  it("hears the asks: over the picture, over a card with its words hidden, over black for the bonus", () => {
    const { edl } = cut(FILMS["asking"] as ComposeInput);
    const live = edl.promptSegments.filter((p) => p.mode === "live-interviewer");
    expect(live.map((p) => p.questionId)).toEqual([
      "longevity",
      "greatest_lesson",
      "advice_for_young_people",
      "meaning_of_group",
      "bonus_interviewer",
    ]);
    expect(live.find((p) => p.questionId === "greatest_lesson")?.hideText).toBe(true);
    expect(live.find((p) => p.questionId === "meaning_of_group")?.dim).toBe(true);
  });

  it("puts a model's picks on screen, and the rules fill in where they do not fit", () => {
    const { edl } = cut(FILMS["lines-picked"] as ComposeInput);
    const text = (s: (typeof edl.speechSegments)[number], r: { startWord: number; endWord: number }) =>
      s.captions.slice(r.startWord, r.endWord + 1).map((c) => c.text).join(" ");
    const highlights = edl.speechSegments.flatMap((s) => (s.highlights ?? []).map((h) => ({ t: h.treatment, text: text(s, h) })));
    expect(highlights.find((h) => h.t === "word")?.text).toBe("kettle");
    expect(highlights.some((h) => h.text.includes("hungry"))).toBe(true);
    expect(highlights.some((h) => h.text.includes("nobody ever said"))).toBe(false);
    const keyLines = edl.speechSegments.flatMap((s) => (s.keyLines ?? []).map((l) => text(s, l)));
    expect(keyLines).toContain("I missed the river more than I can say.");
    // Still 4-6 highlights, each a different treatment.
    expect(highlights.length).toBeGreaterThanOrEqual(4);
    expect(new Set(highlights.map((h) => h.t)).size).toBe(highlights.length);
  });

  it.each(Object.keys(FILMS))("%s is cut as before", async (name) => {
    const input = FILMS[name];
    if (input === undefined) throw new Error(name);
    const text = JSON.stringify(cut(input), null, 1);
    const path = new URL(`./golden/life-advice-2.${name}.json`, import.meta.url);
    if (process.env["UPDATE_GOLDEN"] === "1") await writeFile(path, text);
    expect(text).toBe(await readFile(path, "utf8"));
  });
});

describe("preview review", () => {
  it("does not offer to restore the interviewer's recorded questions", () => {
    const input = asked(film());
    const { edl } = cut(input);
    for (const answer of fittedAnswers(edl, input.answers)) {
      const prompt = edl.promptSegments.find((p) => p.mode === "live-interviewer" && p.assetId === answer.assetId);
      if (prompt?.mode === "live-interviewer") {
        expect(answer.omitted.every((r) => r.startMs >= prompt.sourceOutMs)).toBe(true);
      }
    }
  });

  it("flags a rapid cut, a jump and repeated framing, ignoring muted source audio", () => {
    const { edl } = cut(film());
    const subject = edl.visualSegments.find((s) => s.kind === "interview")!;
    const shot = { ...subject, transitionIn: { type: "cut" as const, durationMs: 0 } };
    const review = reviewCut({
      ...edl,
      visualSegments: [
        { ...shot, startMs: 0, sourceInMs: 0, sourceOutMs: 800, durationMs: 800 },
        { ...shot, startMs: 800, sourceInMs: 3000, sourceOutMs: 11000, durationMs: 8000 },
      ],
    }, new Map([["broll-family", "silent"]]));
    expect(review.map((n) => n.code)).toEqual(["SHORT_SHOT", "FRAMING", "JUMP"]);
    const audio = reviewCut(edl, new Map([["broll-family", "silent"], ["broll-candid", "quiet"]]));
    expect(audio.filter((n) => n.code === "AUDIO")).toMatchObject([{ atMs: 0 }]);
  });

  it("selects different family footage without reusing frames or moving speech", () => {
    const input = film({ moreFamily: false });
    const scores = Array.from({ length: 280 }, (_, i) => i);
    const { edl } = cut({ ...input, footageScores: { "broll-family": scores } });
    const original = cut(input).edl;
    expect(edl.speechSegments).toEqual(original.speechSegments);
    expect(validate(input, edl).ok).toBe(true);
    const family = (doc: typeof edl) => doc.visualSegments.flatMap((s) =>
      s.kind === "broll" && s.assetId === "broll-family" ? [s] : []);
    const clips = family(edl);
    expect(clips).not.toEqual(family(original));
    expect(clips.length).toBeGreaterThan(1);
    for (const [i, clip] of clips.entries()) {
      expect(clip.sourceInMs).toBeGreaterThanOrEqual(clips[i - 1]?.sourceOutMs ?? 0);
    }
  });
});

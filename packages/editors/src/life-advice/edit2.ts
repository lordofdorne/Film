import type { EDL, Highlight, HighlightTreatment, QuestionPromptSegment, SpeechSegment, WordCaption } from "@film/edl";
import { questionTextKey } from "@film/templates";

import type { ComposeInput, ComposeResult, IngestedAnswer, SpeechRun } from "../material.js";
import { findAsk, type Ask } from "../ask.js";
import { framingLadder, planCoverage, type CoverInsert, type EmphasisWindow } from "../coverage.js";
import { findQuote, pickHighlight, pickKeyLines, type PickedHighlight, type WordRange } from "../lines.js";
import { fitMusic } from "../music.js";
import { bestStart } from "../footage.js";
import { shapeAnswer, sharesFor } from "../shaping.js";
import { alignToRuns, captionsWithin, timedWordsOf } from "../words.js";
import {
  READING_BASE_MS,
  READING_MS_PER_WORD,
  clamp,
  distributeWords,
  grid,
  gridDown,
  questionTextOf,
  unusedAssetNotes,
  VisualTimeline,
} from "../toolkit.js";

/**
 * life-advice@2: the reference film's shape, for anyone (docs/reference/
 * life-advice-reference.md §8, rules 1-12).
 *
 *   candid open, with its sound          the opening line over it
 *   the title, on black                  carried over the fade-up
 *   identity                             name and age over it; the early photo cuts in
 *   four questions                       over picture, a card, over picture, a dip
 *                                        b-roll from one gathering, highlights, key-line captions
 *   the keepsake handed over, sound on   then the group photo, then the keepsake on black
 *   end title, bonus card, bonus answer  black, the dedication, black
 *
 * Into black is a cut, out of black a fade-up; pictures never dissolve into
 * each other. The music comes in at the title and leaves with the dedication.
 *
 * The same craft as the v1 editor where the films agree (shaping, the cover
 * planner, the heard ask); the beats and what goes on screen are this film's.
 */
export const editLifeAdvice2 = (input: ComposeInput): ComposeResult => {
  const { template } = input;
  const editing = template.editing as {
    preRollHandleMs: number;
    postRollHandleMs: number;
    fadeMs: number;
    photoHoldMs: { min: number; max: number };
    brollMs: { min: number; max: number };
    openingContextMs: { min: number; max: number };
    adaptiveSpeechMs: { lean: number; rich: number };
    minSubjectVisibleBeforeInsertMs: number;
    returnToSubjectBeforeAnswerEndsMs: number;
    brollPerQuestion?: Readonly<Record<string, number>>;
    questionTreatment?: Readonly<Record<string, string>>;
    highlightOrder?: readonly HighlightTreatment[];
    highlightQuestions?: readonly string[];
    captionShare?: number;
    clipSoundGainDb?: number;
    interviewScales?: readonly number[];
    maxInterviewUpscaleRatio?: number;
  };
  const notes: string[] = [];

  /* How much was said, and so how much room the pictures get (as in v1). */
  const speechMs = input.answers.reduce((total, a) => {
    const first = a.runs[0];
    const last = a.runs[a.runs.length - 1];
    return first === undefined || last === undefined ? total : total + (last.endMs - first.startMs);
  }, 0);
  const { lean, rich } = editing.adaptiveSpeechMs;
  const fit = rich <= lean ? 0 : clamp((speechMs - lean) / (rich - lean), 0, 1);
  const flex = (range: { min: number; max: number }): number => grid(range.min + (range.max - range.min) * fit);

  /* The heard ask, taken out of each answer before anything measures it (as in v1). */
  const asks = new Map<string, Ask>();
  const withoutAsk = (a: IngestedAnswer): IngestedAnswer => {
    if (input.interviewer !== "asking") return a;
    const timed = timedWordsOf(a);
    if (timed === undefined) return a;
    const aligned = alignToRuns(timed, a.runs);
    const ask = findAsk(aligned, questionTextOf(template, a.questionId));
    if (ask === undefined) {
      notes.push(`"${a.questionId}": no ask heard at the start of the take; the question goes on screen`);
      return a;
    }
    asks.set(a.questionId, ask);
    const rest = timed.filter((_, i) => (aligned[i]?.startMs ?? 0) >= ask.answerStartMs);
    const runs = a.runs
      .filter((r) => r.endMs > ask.answerStartMs)
      .map((r) => ({ startMs: Math.max(r.startMs, ask.answerStartMs), endMs: r.endMs }));
    return { ...a, runs, words: rest, spoken: rest.map((w) => w.text).join(" ") };
  };
  const byQuestion = new Map(input.answers.map((a) => [a.questionId, withoutAsk(a)]));
  const answer = (id: string): IngestedAnswer | undefined => byQuestion.get(id);

  /**
   * Whether this film may show a question's words: compose lists the ones
   * whose wording resolves for this person (and any the project config
   * picked). The bonus asks after the interviewer by name, and a film with no
   * name has no words for it — the render cannot draw a key that was never
   * resolved.
   */
  const shows = (questionId: string): boolean => input.promptQuestionIds.includes(questionId);

  const questionReadMs = (questionId: string): number => {
    // Either wording may be the one shown, so there is time for the longer.
    const plain = template.questions.find((q) => q.id === questionId)?.textWithoutDetails ?? "";
    const words = Math.max(...[questionTextOf(template, questionId), plain].map((t) => t.split(/\s+/).filter((w) => w.length > 0).length));
    const { min, max } = template.questionPrompt.cardMs;
    return grid(clamp(READING_BASE_MS + words * READING_MS_PER_WORD, min, max));
  };

  const visual = new VisualTimeline();
  const speech: SpeechSegment[] = [];
  const prompts: QuestionPromptSegment[] = [];

  const PRE = editing.preRollHandleMs;
  const POST = editing.postRollHandleMs;
  const CUT = { type: "cut", durationMs: 0 } as const;
  /**
   * Out of black: a fade-up, its length the reference's for that beat (§6):
   * 1.8-2 s into the identity, 1.5 s for the bonus answer, 0.4 s after a
   * question card, which is already a pause.
   */
  const FADE_UP = { type: "fade", durationMs: 1_500 } as const;
  const LONG_FADE_UP = { type: "fade", durationMs: 1_800 } as const;
  const CARD_FADE_UP = { type: "fade", durationMs: 500 } as const;
  const FLICKER_MS = 1_200;
  const CLIP_SOUND = { gainDb: editing.clipSoundGainDb ?? -6 } as const;
  /** The template's answer gap, after which an answer may start under a prompt. */
  const PROMPT_GAP_MS = Math.max(template.questionPrompt.answerGapMs, 300);

  /** A source window the clip actually contains, or nothing below `floorMs` (as in v1). */
  const sourceWindow = (assetId: string, wantInMs: number, wantMs: number, floorMs: number) => {
    const available = input.assetDurationMs[assetId];
    if (available === undefined || available <= 0) return { inMs: wantInMs, durationMs: wantMs };
    const inMs = gridDown(Math.max(0, Math.min(wantInMs, available - wantMs)));
    const durationMs = gridDown(Math.min(wantMs, available - inMs));
    return durationMs < floorMs ? undefined : { inMs, durationMs };
  };

  /* ── the b-roll: short pieces of one gathering (rule 9) ─────────────── */
  /**
   * Every insert the film wants, cut ahead of time from the family clips so
   * no two show the same moment: spread evenly through each clip, the clips
   * taking turns. An answer takes its inserts from the front of the queue.
   */
  const brollPer = editing.brollPerQuestion ?? {};
  const wantedInserts = Object.values(brollPer).reduce((t, n) => t + n, 0);
  const insertMs = flex(editing.brollMs);
  type Excerpt = { readonly assetId: string; readonly slotId: string; readonly inMs: number; readonly durationMs: number };
  const familyClips = ["video_family", "video_family_more"]
    .map((slotId) => ({ slotId, assetId: input.brollAssetIds[slotId] }))
    .filter((c): c is { slotId: string; assetId: string } => c.assetId !== undefined)
    .map((c) => ({ ...c, durationMs: input.assetDurationMs[c.assetId] ?? insertMs * wantedInserts }));
  const excerpts: Excerpt[] = (() => {
    const totalMs = familyClips.reduce((t, c) => t + c.durationMs, 0);
    if (totalMs <= 0) return [];
    const perClip = familyClips.map((c) => {
      // As many as the clip holds without repeating a frame, in proportion to its length.
      const fits = Math.floor(c.durationMs / insertMs);
      const n = Math.min(fits, Math.round((wantedInserts * c.durationMs) / totalMs));
      return Array.from({ length: n }, (_, k) => {
        const inMs = gridDown(((c.durationMs - insertMs) * (k + 0.5)) / n);
        const start = bestStart(input.footageScores?.[c.assetId], inMs, insertMs,
          gridDown(c.durationMs * k / n), gridDown(c.durationMs * (k + 1) / n));
        return sourceWindow(c.assetId, start, insertMs, editing.brollMs.min);
      })
        .filter((w): w is { inMs: number; durationMs: number } => w !== undefined)
        .map((w) => ({ assetId: c.assetId, slotId: c.slotId, ...w }));
    });
    const out: Excerpt[] = [];
    for (let k = 0; perClip.some((list) => k < list.length); k += 1) {
      for (const list of perClip) {
        const e = list[k];
        if (e !== undefined) out.push(e);
      }
    }
    return out;
  })();
  if (excerpts.length < wantedInserts) {
    notes.push(`the family clips give ${String(excerpts.length)} of the ${String(wantedInserts)} inserts the film wants`);
  }
  let nextExcerpt = 0;

  /* ── highlights: which answer carries which treatment (rule 7) ─────── */
  const highlightOrder = editing.highlightOrder ?? [];
  const highlightPlan = (editing.highlightQuestions ?? []).map((questionId, k) => ({
    questionId,
    treatment: highlightOrder[k] ?? "build",
  }));
  const usedTreatments = new Set<HighlightTreatment>();
  /** Highlights an answer had no line for: a later answer with none planned may. */
  const owed: HighlightTreatment[] = [];
  const captionShare = editing.captionShare ?? 0;
  /** Which side the bar is drawn on, so the planner moves the crop away from it. */
  const barSide = (template.styling as { highlight?: { bar?: { side?: "left" | "right" } } }).highlight?.bar?.side ?? "right";

  const allowedScales = editing.interviewScales ?? [1];
  const maxUpscale = editing.maxInterviewUpscaleRatio ?? 1.15;
  const frame = input.frame ?? { width: 1440, height: 1080 };
  const ladderFor = (assetId: string) => framingLadder(allowedScales, maxUpscale, input.assetSize?.[assetId], frame);

  const ENDS_SENTENCE = /[.?!]["'”’)]*$/;
  const SENTENCE_GAP_MS = 200;
  const ASK_HANDLE_MS = 300;

  /** What goes over an answer's first frames, before anybody speaks. */
  type Question =
    | { readonly kind: "none" }
    /** The ask heard over the subject, or the question on screen over them; `dim` darkens the picture. */
    | { readonly kind: "over"; readonly dim: boolean }
    /** On black: the ask is heard over a card (or the question is on it), then the picture fades up. */
    | { readonly kind: "card" };

  type Insert =
    | { readonly kind: "photo"; readonly slotId: string; readonly flicker: boolean; readonly glow?: boolean }
    | { readonly kind: "broll"; readonly excerpt: Excerpt };

  type AnswerOptions = {
    readonly question: Question;
    readonly transitionIn: { readonly type: "cut" | "fade"; readonly durationMs: number };
    readonly inserts?: readonly Insert[];
    readonly highlights?: readonly HighlightTreatment[];
    readonly keyLines?: boolean;
    /** Text keys laid over the answer's first two shots: the identity's name and age. */
    readonly overlays?: readonly string[];
  };

  /**
   * One answer on screen. The same layout as v1's `placeAnswer` — pieces of
   * take end to end, the ask heard, the cover planned over the trims — plus
   * this film's things: several inserts, highlights picked from the words
   * and held on the tightest framing, key-line captions, and the question
   * over the picture, on a card, or in a dip.
   */
  const placeAnswer = (questionId: string, pieceRuns: readonly (readonly SpeechRun[])[], options: AnswerOptions): void => {
    const a = answer(questionId);
    if (a === undefined) return;
    const ask = asks.get(questionId);

    type Piece = {
      readonly runs: readonly SpeechRun[];
      readonly speechStart: number;
      readonly speechEnd: number;
      sourceIn: number;
      sourceOut: number;
      at: number;
      readonly askOnly?: boolean;
    };
    const pieces: Piece[] = pieceRuns
      .filter((runs) => runs.length > 0)
      .map((runs) => {
        const speechStart = runs[0]?.startMs ?? 0;
        const speechEnd = runs[runs.length - 1]?.endMs ?? 0;
        return {
          runs,
          speechStart,
          speechEnd,
          sourceIn: grid(Math.max(0, speechStart - PRE)),
          sourceOut: Math.min(grid(speechEnd + POST), gridDown(a.durationMs)),
          at: 0,
        };
      });
    if (pieces.length === 0) {
      notes.push(`skipped "${questionId}": no speech detected`);
      return;
    }
    const first = pieces[0] as Piece;

    /* The question. */
    let question = options.question;
    // Nothing heard and no words to show: no question at all.
    if (ask === undefined && question.kind !== "none" && !shows(questionId)) question = { kind: "none" };
    /** Where a heard ask over the picture sits in the take. */
    let askOver: { readonly sourceIn: number; readonly sourceOut: number } | undefined;
    /** Shown on screen over the picture: how long, from the answer's start. */
    let shownMs = 0;
    if (question.kind === "over" && ask !== undefined) {
      const askIn = gridDown(ask.words[0]?.startMs ?? ask.endMs);
      const askOut = Math.ceil(ask.endMs / 100) * 100;
      askOver = { sourceIn: askIn, sourceOut: askOut };
      if (first.speechStart - askOut >= ASK_HANDLE_MS) {
        first.sourceIn = gridDown(Math.max(0, askIn - PRE));
      } else {
        pieces.unshift({ runs: [], speechStart: askIn, speechEnd: askOut, sourceIn: gridDown(Math.max(0, askIn - PRE)), sourceOut: askOut, at: 0, askOnly: true });
        first.sourceIn = Math.min(first.sourceIn, gridDown(first.speechStart - ASK_HANDLE_MS));
      }
    } else if (question.kind === "over") {
      /**
       * Nobody asked: the question goes on screen over the subject before
       * they answer, on the quiet start of the take. A take that starts
       * talking at once has no room for it, so it goes on a card instead.
       */
      const before = a.runs.filter((r) => r.endMs <= first.speechStart).at(-1)?.endMs ?? 0;
      const want = questionReadMs(questionId) + PROMPT_GAP_MS;
      const quietIn = gridDown(Math.max(before, first.speechStart - want));
      if (first.speechStart - quietIn - PROMPT_GAP_MS >= 1_500) {
        first.sourceIn = quietIn;
        shownMs = gridDown(first.speechStart - quietIn - PROMPT_GAP_MS);
      } else {
        notes.push(`"${questionId}": the take starts talking at once, so its question goes on a card`);
        question = { kind: "card" };
      }
    }

    for (let i = 0; i + 1 < pieces.length; i += 1) {
      const p = pieces[i];
      const n = pieces[i + 1];
      if (p === undefined || n === undefined || p.askOnly === true) continue;
      if (p.sourceOut > n.sourceIn) {
        const mid = grid((p.speechEnd + n.speechStart) / 2);
        p.sourceOut = mid;
        n.sourceIn = mid;
      }
    }
    let total = 0;
    for (const p of pieces) {
      p.at = total;
      total += Math.max(0, p.sourceOut - p.sourceIn);
    }
    if (total < 1000) {
      notes.push(`skipped "${questionId}": usable range too short`);
      return;
    }

    /* A card on black: the question on it, or the ask heard over it (rule 4). */
    let transitionIn = options.transitionIn;
    if (question.kind === "card") {
      const heard = ask !== undefined;
      const askMs = heard ? Math.ceil((ask.endMs - (ask.words[0]?.startMs ?? ask.endMs)) / 100) * 100 : 0;
      const cardStart = visual.endMs;
      /**
       * 1.4 s on black, then the picture fades up and the text stays over it
       * about 3 s more (§5); with the ask heard, long enough to hear it out.
       */
      const onBlackMs = Math.max(1_400, heard ? askMs + 500 : 0);
      visual.push({
        id: `v_card_${questionId}`,
        kind: "black",
        durationMs: onBlackMs + CARD_FADE_UP.durationMs,
        transitionIn: CUT,
        // Heard but with no words to show: the ask on plain black.
        ...(shows(questionId)
          ? { textKey: questionTextKey(questionId), textStyle: "question" as const, reveal: "cut" as const, carryMs: 3_000 }
          : {}),
      });
      if (heard) {
        const askIn = gridDown(ask.words[0]?.startMs ?? ask.endMs);
        const askOut = askIn + askMs;
        prompts.push({
          id: `p_${questionId}`,
          questionId,
          mode: "live-interviewer",
          startMs: cardStart + 200,
          durationMs: askMs,
          assetId: a.assetId,
          sourceInMs: askIn,
          sourceOutMs: askOut,
          hideText: true,
          captions: askCaptions(ask, askIn, askMs),
        });
      }
      transitionIn = CARD_FADE_UP;
    }

    const beatStart = visual.endMs - transitionIn.durationMs;
    const pieceAt = (t: number): Piece => [...pieces].reverse().find((p) => p.at <= t) ?? (pieces[0] as Piece);

    if (askOver !== undefined && ask !== undefined && question.kind === "over") {
      const host = pieces.find((p) => p.sourceIn <= askOver.sourceIn && p.sourceOut >= askOver.sourceOut) ?? pieces[0];
      if (host !== undefined) {
        const durationMs = askOver.sourceOut - askOver.sourceIn;
        prompts.push({
          id: `p_${questionId}`,
          questionId,
          mode: "live-interviewer",
          startMs: beatStart + host.at + (askOver.sourceIn - host.sourceIn),
          durationMs,
          assetId: a.assetId,
          sourceInMs: askOver.sourceIn,
          sourceOutMs: askOver.sourceOut,
          ...(question.dim ? { dim: true } : {}),
          captions: askCaptions(ask, askOver.sourceIn, durationMs),
        });
      }
    } else if (shownMs > 0 && question.kind === "over") {
      const words = questionTextOf(template, questionId).split(/\s+/).filter((w) => w.length > 0);
      prompts.push({
        id: `p_${questionId}`,
        questionId,
        mode: "text-only",
        startMs: beatStart,
        durationMs: shownMs,
        ...(question.dim ? { dim: true } : {}),
        captions: distributeWords(words, [{ startMs: 0, endMs: shownMs }], 0, shownMs),
      });
    }

    /* The speech, one segment per stretch, and what of it goes on screen. */
    const timed = timedWordsOf(a);
    const aligned = timed === undefined ? undefined : alignToRuns(timed, a.runs);
    type Placed = { segment: SpeechSegment; captions: WordCaption[]; offset: number; taken: WordRange[] };
    const placed: Placed[] = [];
    pieces.forEach((p, i) => {
      if (p.askOnly === true) return;
      const speechStartMs = grid(beatStart + p.at + (p.speechStart - p.sourceIn));
      const speechDur = Math.min(grid(p.speechEnd - p.speechStart), gridDown(a.durationMs) - grid(p.speechStart));
      const timedCaptions = aligned === undefined ? [] : captionsWithin(aligned, p.speechStart, p.speechEnd, p.speechStart, speechDur);
      const captions =
        timedCaptions.length > 0
          ? timedCaptions
          : distributeWords(a.spoken.split(/\s+/).filter((w) => w.length > 0), p.runs, p.speechStart, speechDur);
      const pieceSuffix = pieces.filter((x) => x.askOnly !== true).length > 1 ? `_${String(i + 1)}` : "";
      const segment: SpeechSegment = {
        id: `s_${questionId}${pieceSuffix}`,
        questionId,
        assetId: a.assetId,
        startMs: speechStartMs,
        durationMs: speechDur,
        sourceInMs: grid(p.speechStart),
        sourceOutMs: grid(p.speechStart) + speechDur,
        captions,
      };
      speech.push(segment);
      placed.push({ segment, captions, offset: speechStartMs - beatStart, taken: [] });
    });

    /** A model's picks for this answer, placed in one stretch's words (Block 5b). */
    const quoted = (at: Placed, quotes: readonly string[] | undefined): WordRange[] =>
      (quotes ?? []).flatMap((q) => {
        const r = findQuote(at.captions, q);
        return r === undefined ? [] : [r];
      });

    /**
     * Highlights: for each treatment this answer carries, the best line in
     * any of its stretches, preferring a stretch not already used so two
     * highlights do not crowd one moment. Clear of the question on screen.
     */
    const emphasis: EmphasisWindow[] = [];
    const chosen = new Map<Placed, Highlight[]>();
    /** The best line for one treatment, over all of the answer's stretches. */
    const bestLine = (treatment: HighlightTreatment, hanging: boolean): { at: Placed; h: PickedHighlight; score: number } | undefined => {
      let best: { at: Placed; h: PickedHighlight; score: number } | undefined;
      for (const at of placed) {
        const clearOfQuestion: WordRange[] = at.captions
          .map((c, k) => ({ c, k }))
          .filter(({ c }) => at.offset + c.startMs < shownMs + 3_000 * (question.kind === "card" ? 1 : 0))
          .map(({ k }) => ({ startWord: k, endWord: k }));
        const preferred = quoted(at, treatment === "word" ? (a.lines?.word === undefined ? [] : [a.lines.word]) : a.lines?.highlights);
        const h = pickHighlight(at.captions, at.segment.durationMs, treatment, [...at.taken, ...clearOfQuestion], preferred, hanging);
        if (h === undefined) continue;
        const crowded = emphasis.some(
          (e) => at.offset + h.startMs < e.endMs + 4_000 && e.startMs < at.offset + h.startMs + h.durationMs + 4_000,
        );
        const score = h.score - (chosen.has(at) ? 2 : 0) - (crowded ? 100 : 0);
        if (best === undefined || score > best.score) best = { at, h, score };
      }
      return best === undefined || best.score < -50 ? undefined : best;
    };
    for (const planned of options.highlights ?? []) {
      // A line that does not fit the planned treatment may fit another: how
      // it is drawn matters less than showing a whole thought.
      // Each is still drawn its own way (rule 7), and a line left on a comma
      // is the last resort.
      const treatments = [
        ...(usedTreatments.has(planned) ? [] : [planned]),
        ...highlightOrder.filter((t) => t !== planned && t !== "word" && !usedTreatments.has(t)),
      ];
      const found = [false, true]
        .flatMap((hanging) => treatments.map((treatment) => ({ treatment, best: bestLine(treatment, hanging) })))
        .find((x) => x.best !== undefined);
      if (found?.best === undefined) {
        notes.push(`"${questionId}": no line fits a ${planned} highlight`);
        owed.push(planned);
        continue;
      }
      const { treatment, best } = found;
      usedTreatments.add(treatment);
      const { at, h } = best;
      const list = chosen.get(at) ?? [];
      list.push({ treatment, startWord: h.startWord, endWord: h.endWord, startMs: h.startMs, durationMs: h.durationMs });
      chosen.set(at, list);
      at.taken.push({ startWord: h.startWord, endWord: h.endWord });
      // Held at least as long as a shot can be, so the framing is not a flinch.
      emphasis.push({
        startMs: grid(at.offset + h.startMs),
        endMs: grid(at.offset + h.startMs + Math.max(h.durationMs, 1_500)),
        ...(treatment === "sideBar" || treatment === "sideBarLetters" ? { barSide } : {}),
      });
    }
    /**
     * Key lines: about `captionShare` of the whole answer, not of each
     * stretch — a stretch that got no line, or a short one, leaves its share
     * to the stretches after it.
     */
    const answerSpeechMs = placed.reduce((t, at) => t + at.segment.durationMs, 0);
    let captionedMs = 0;
    let speechLeftMs = answerSpeechMs;
    for (const at of placed) {
      const hs = chosen.get(at);
      if (hs !== undefined) at.segment.highlights = hs.sort((x, y) => x.startMs - y.startMs);
      if (options.keyLines === true && speechLeftMs > 0) {
        const share = clamp((captionShare * answerSpeechMs - captionedMs) / speechLeftMs, 0, 1);
        const lines = pickKeyLines(at.captions, share, at.taken, quoted(at, a.lines?.keyLines));
        if (lines.length > 0) at.segment.keyLines = lines;
        captionedMs += lines.reduce(
          (t, l) => t + ((at.captions[l.endWord]?.endMs ?? 0) - (at.captions[l.startWord]?.startMs ?? 0)),
          0,
        );
      }
      speechLeftMs -= at.segment.durationMs;
    }

    /* The trims, and where a framing may change (as in v1). */
    const joins = pieces.slice(1).map((p, i) => {
      const before = pieces[i];
      const lastWord = aligned?.filter((w) => w.endMs <= (before?.speechEnd ?? 0) + 50).at(-1);
      return { atMs: p.at, sentence: before?.askOnly === true || lastWord === undefined || ENDS_SENTENCE.test(lastWord.text) };
    });
    const toAnswerTime = (p: Piece, sourceMs: number): number => p.at + (sourceMs - p.sourceIn);
    const sentenceEnds: number[] = [];
    for (const p of pieces) {
      if (p.askOnly === true) continue;
      if (aligned !== undefined) {
        const inside = aligned.filter((w) => w.startMs >= p.speechStart - 1 && w.endMs <= p.speechEnd + 1);
        inside.forEach((w, k) => {
          const next = inside[k + 1];
          if (next === undefined || !ENDS_SENTENCE.test(w.text) || next.startMs - w.endMs < SENTENCE_GAP_MS) return;
          sentenceEnds.push(toAnswerTime(p, (w.endMs + next.startMs) / 2));
        });
      } else {
        p.runs.slice(1).forEach((r, k) => {
          const prev = p.runs[k];
          if (prev !== undefined) sentenceEnds.push(toAnswerTime(p, (prev.endMs + r.startMs) / 2));
        });
      }
    }

    /* The cover: photographs and b-roll excerpts, which the planner places. */
    const inserts = (options.inserts ?? []).filter((ins) =>
      ins.kind === "broll" ? true : input.stills.some((s) => s.slotId === ins.slotId),
    );
    const cover: CoverInsert[] = inserts.map((ins, k) => ({
      id: `insert_${String(k)}`,
      durationMs: ins.kind === "photo" ? flex(editing.photoHoldMs) : ins.excerpt.durationMs,
      minMs: ins.kind === "photo" ? editing.photoHoldMs.min : editing.brollMs.min,
    }));
    const previousShot = visual.segments[visual.segments.length - 1];
    const plan = planCoverage({
      durationMs: total,
      joins,
      sentenceEnds,
      inserts: cover,
      emphasis,
      ladder: ladderFor(a.assetId),
      // Never over the question while it is on screen.
      subjectFirstMs: Math.max(editing.minSubjectVisibleBeforeInsertMs, shownMs + 1_000),
      subjectLastMs: editing.returnToSubjectBeforeAnswerEndsMs,
      startTight: previousShot?.kind === "interview" && previousShot.scale === 1,
    });
    for (const note of plan.notes) notes.push(`"${questionId}": ${note}`);
    if (joins.length > 0) {
      notes.push(
        `"${questionId}": ${String(joins.length)} trim(s): ${String(plan.covered)} covered, ` +
          `${String(plan.reframed)} reframed, ${String(plan.jumpCuts)} jump cut(s)`,
      );
    }
    if (plan.unplaced.length > 0) {
      notes.push(`"${questionId}": no room for ${String(plan.unplaced.length)} of its ${String(cover.length)} inserts`);
    }

    const overlays = [...(options.overlays ?? [])];
    plan.shots.forEach((shot, k) => {
      const id = `v_${questionId}_${String(k + 1)}`;
      const tIn = k === 0 ? transitionIn : CUT;
      const overlay = shot.kind === "subject" && overlays.length > 0 ? overlays.shift() : undefined;
      const withOverlay = overlay === undefined ? {} : { overlayTextKey: overlay };
      if (shot.kind === "subject") {
        const p = pieceAt(shot.startMs);
        const sourceIn = p.sourceIn + (shot.startMs - p.at);
        visual.push({
          id,
          kind: "interview",
          durationMs: shot.durationMs,
          transitionIn: tIn,
          assetId: a.assetId,
          sourceInMs: sourceIn,
          sourceOutMs: sourceIn + shot.durationMs,
          scale: shot.scale,
          ...(shot.offsetX !== 0 ? { offsetX: shot.offsetX } : {}),
          ...withOverlay,
        });
        return;
      }
      const ins = inserts[Number(shot.id.replace("insert_", ""))];
      if (ins === undefined) return;
      if (ins.kind === "photo") {
        const st = input.stills.find((s) => s.slotId === ins.slotId);
        if (st === undefined) return;
        // A flicker plays over the end of the shot before it, so the photo
        // starts that much earlier and everything after stays where it was.
        const flicker = ins.flicker && k > 0;
        visual.push({
          id,
          kind: "photo",
          durationMs: shot.durationMs + (flicker ? FLICKER_MS : 0),
          transitionIn: flicker ? { type: "flicker", durationMs: FLICKER_MS } : tIn,
          assetId: st.assetId,
          slotId: st.slotId,
          focalPoint: { x: 0.5, y: 0.42 },
          motion: "in",
          intensity: 0.3,
          entry: "cut",
          ...(ins.glow === true ? { glow: true } : {}),
        });
      } else {
        const e = ins.excerpt;
        visual.push({
          id,
          kind: "broll",
          durationMs: shot.durationMs,
          transitionIn: tIn,
          assetId: e.assetId,
          slotId: e.slotId,
          sourceInMs: e.inMs,
          sourceOutMs: e.inMs + shot.durationMs,
        });
      }
    });
  };

  /** The ask's words as a prompt's captions, from `fromMs` in the take. */
  function askCaptions(ask: Ask, fromMs: number, durationMs: number): WordCaption[] {
    return ask.words.map((w) => ({
      text: w.text,
      startMs: clamp(w.startMs - fromMs, 0, durationMs - 1),
      endMs: clamp(Math.max(w.endMs - fromMs, w.startMs - fromMs + 1), 1, durationMs),
    }));
  }

  const shares = sharesFor(template, new Set(input.answers.filter((a) => a.runs.length > 0).map((a) => a.questionId)));

  /** An answer fitted to its share (as in v1), then placed. */
  const addAnswer = (questionId: string, options: AnswerOptions): void => {
    const a = answer(questionId);
    if (a === undefined) return;
    const share = shares.get(questionId);
    const timed = timedWordsOf(a);
    const first = a.runs[0];
    const last = a.runs[a.runs.length - 1];
    if (share === undefined || timed === undefined || first === undefined || last === undefined) {
      placeAnswer(questionId, [a.runs], options);
      return;
    }
    const shaped = shapeAnswer(alignToRuns(timed, a.runs), share, undefined, a.keep);
    if (shaped.untouched || shaped.spans.length === 0) {
      placeAnswer(questionId, [a.runs], options);
      return;
    }
    const pieceRuns = shaped.spans.map((span) =>
      a.runs
        .filter((r) => r.endMs > span.startMs && r.startMs < span.endMs)
        .map((r) => ({ startMs: Math.max(r.startMs, span.startMs), endMs: Math.min(r.endMs, span.endMs) })),
    );
    placeAnswer(questionId, pieceRuns, options);
    const seconds = (ms: number): string => `${String(Math.round(ms / 1000))} s`;
    notes.push(
      `"${questionId}": ${seconds(shaped.spokenMs)} shaped to ${seconds(shaped.keptMs)} (share ${seconds(share)}): ` +
        `kept ${String(shaped.keptUnits)} of ${String(shaped.units)} sentences`,
    );
  };

  /* ── 1. the candid open, heard (rule 2) ─────────────────────────────── */
  const candid = input.brollAssetIds["video_candid"];
  if (candid === undefined) throw new Error('no clip supplied for slot "video_candid"');
  const wantOpen = flex(editing.openingContextMs);
  const open = sourceWindow(candid, 0, wantOpen, 1_000) ?? { inMs: 0, durationMs: wantOpen };
  if (open.durationMs < wantOpen) notes.push(`the candid clip is only ${String(open.durationMs)}ms; the film opens on what there is`);
  visual.push({
    id: "v_open",
    kind: "broll",
    durationMs: open.durationMs,
    transitionIn: CUT,
    overlayTextKey: "opening",
    assetId: candid,
    slotId: "video_candid",
    sourceInMs: open.inMs,
    sourceOutMs: open.inMs + open.durationMs,
    sound: CLIP_SOUND,
  });

  /* ── 2. the title on black, carried over the fade-up (rule 3) ────────── */
  const title = visual.push({
    id: "v_main_title",
    kind: "title",
    // 8.4 s in the reference: on black, then over the picture as it fades up.
    durationMs: 3_400 + LONG_FADE_UP.durationMs,
    transitionIn: CUT,
    textKey: "mainTitle",
    reveal: "finalWord",
    carryMs: 3_200,
  });

  /* ── 3. identity: name and age over it, the early photo cuts in ───── */
  // The reference flickers it in. The owner watched it in a real film and
  // asked for it gone (2026-12-09): the flash read as a glitch, and the
  // photograph with its glow, straight after, is what works.
  addAnswer("identity", {
    question: { kind: "none" },
    transitionIn: LONG_FADE_UP,
    inserts: [{ kind: "photo", slotId: "photo_early", flicker: false, glow: true }],
    overlays: ["identityName", "identityAge"],
  });

  /* ── 4-7. the four questions ───────────────────────────────────────── */
  const treatments = editing.questionTreatment ?? {};
  const questionOf = (id: string): Question => {
    switch (treatments[id]) {
      case "card":
        return { kind: "card" };
      case "dip":
        return { kind: "over", dim: true };
      case "over":
        return { kind: "over", dim: false };
      default:
        return { kind: "none" };
    }
  };
  for (const id of ["longevity", "greatest_lesson", "advice_for_young_people", "meaning_of_group"]) {
    const n = brollPer[id] ?? 0;
    const inserts: Insert[] = excerpts.slice(nextExcerpt, nextExcerpt + n).map((excerpt) => ({ kind: "broll", excerpt }));
    nextExcerpt += inserts.length;
    const planned = highlightPlan.filter((h) => h.questionId === id).map((h) => h.treatment);
    addAnswer(id, {
      question: questionOf(id),
      transitionIn: CUT,
      inserts,
      highlights: planned.length > 0 ? planned : owed.splice(0, 2),
      keyLines: true,
    });
  }

  /* ── 8. the keepsake handed over, heard; the group photo (rule 11) ─── */
  const keepsakeClip = input.brollAssetIds["keepsake"];
  const keepsakeStill = input.stills.find((s) => s.slotId === "keepsake");
  const group = input.stills.find((s) => s.slotId === "photo_group");
  const holdMs = flex(editing.photoHoldMs);
  if (keepsakeClip !== undefined) {
    // The hand-over is the ending's long moment: about 14 s in the reference.
    const shot = sourceWindow(keepsakeClip, 0, 14_000, 1_500);
    if (shot === undefined) {
      notes.push("the keepsake clip is too short to hold a beat");
    } else {
      // On a cut after the last word, so its sound is never under a voice.
      visual.push({
        id: "v_keepsake",
        kind: "broll",
        durationMs: shot.durationMs,
        transitionIn: CUT,
        assetId: keepsakeClip,
        slotId: "keepsake",
        sourceInMs: shot.inMs,
        sourceOutMs: shot.inMs + shot.durationMs,
        sound: CLIP_SOUND,
      });
    }
  } else if (keepsakeStill !== undefined) {
    visual.push({
      id: "v_keepsake",
      kind: "photo",
      durationMs: holdMs,
      transitionIn: CUT,
      assetId: keepsakeStill.assetId,
      slotId: "keepsake",
      focalPoint: { x: 0.5, y: 0.5 },
      motion: "still",
      intensity: 0,
      entry: "insetExpand",
    });
  } else {
    notes.push("no keepsake was added; the ending goes straight to the group photograph");
  }
  if (group !== undefined) {
    visual.push({
      id: "v_group_still",
      kind: "photo",
      durationMs: holdMs + 2_000,
      transitionIn: CUT,
      assetId: group.assetId,
      slotId: group.slotId,
      focalPoint: { x: 0.5, y: 0.5 },
      motion: "in",
      intensity: 0.2,
      entry: "cut",
    });
  }

  /* ── 9. the callback: the keepsake as a graphic on black ───────────── */
  /**
   * The keepsake photographed, or the group photo when the keepsake was
   * filmed (a clip has no still to show), small on black, fading out.
   */
  const callback = keepsakeStill ?? group;
  if (callback !== undefined) {
    visual.push({
      id: "v_callback",
      kind: "photo",
      durationMs: 4_000,
      transitionIn: CUT,
      assetId: callback.assetId,
      slotId: callback.slotId,
      focalPoint: { x: 0.5, y: 0.5 },
      motion: "still",
      intensity: 0,
      entry: "cut",
      onBlack: 0.42,
      fadeOutMs: 2_200,
    });
  }

  /* ── 10. black, the end title ──────────────────────────────────────── */
  visual.push({ id: "v_black_beat", kind: "black", durationMs: 2_400, transitionIn: CUT });
  visual.push({
    id: "v_end_title",
    kind: "title",
    // Long enough for the last word to arrive, hold and linger (§5).
    durationMs: 6_000,
    transitionIn: CUT,
    textKey: "endTitle",
    reveal: "finalWord",
  });

  /* ── 11. the bonus: its card, the ask over black, the answer (rule 12) */
  const bonus = answer("bonus_interviewer");
  if (bonus !== undefined && bonus.runs.length > 0) {
    const ask = asks.get("bonus_interviewer");
    const questionFollows = ask !== undefined || shows("bonus_interviewer");
    visual.push({
      id: "v_bonus_card",
      kind: "black",
      // Read in full before anything replaces it: with no question after it,
      // the answer's fade-up must not eat into the card.
      durationMs: 2_500 + (questionFollows ? 0 : FADE_UP.durationMs),
      transitionIn: CUT,
      textKey: "bonusCard",
      reveal: "cut",
    });
    if (ask !== undefined) {
      // Heard, its words on black.
      const askIn = gridDown(ask.words[0]?.startMs ?? ask.endMs);
      const askMs = Math.ceil((ask.endMs - askIn) / 100) * 100;
      const start = visual.endMs;
      visual.push({ id: "v_bonus_ask", kind: "black", durationMs: askMs + 400 + FADE_UP.durationMs, transitionIn: CUT });
      prompts.push({
        id: "p_bonus_interviewer",
        questionId: "bonus_interviewer",
        mode: "live-interviewer",
        startMs: start + 200,
        durationMs: askMs,
        assetId: bonus.assetId,
        sourceInMs: askIn,
        sourceOutMs: askIn + askMs,
        captions: askCaptions(ask, askIn, askMs),
      });
    } else if (shows("bonus_interviewer")) {
      visual.push({
        id: "v_bonus_ask",
        kind: "black",
        durationMs: questionReadMs("bonus_interviewer") + FADE_UP.durationMs,
        transitionIn: CUT,
        textKey: questionTextKey("bonus_interviewer"),
        textStyle: "question",
        reveal: "cut",
      });
    }
    addAnswer("bonus_interviewer", { question: { kind: "none" }, transitionIn: FADE_UP, keyLines: true });
  }

  /* ── 12. a long black, the dedication, black ───────────────────────── */
  visual.push({ id: "v_black_pause", kind: "black", durationMs: 4_000, transitionIn: CUT });
  const dedication = visual.push({
    id: "v_dedication",
    kind: "black",
    durationMs: 4_400,
    transitionIn: CUT,
    textKey: "closing",
    textStyle: "title",
    reveal: "cut",
    fadeOutMs: 2_100,
  });
  visual.push({ id: "v_black_end", kind: "black", durationMs: 1_800, transitionIn: CUT });

  /* The music's ending, fitted on the black before the end title (as in v1). */
  const blackBeat = visual.segments.find((v) => v.id === "v_black_beat");
  const musicFit =
    blackBeat === undefined
      ? fitMusic(input.track, 0, 0, { shortenBy: 0, lengthenBy: 0 })
      : fitMusic(input.track, blackBeat.startMs + blackBeat.durationMs, visual.endMs, { shortenBy: 800, lengthenBy: 2_000 });
  const hold = blackBeat === undefined ? 0 : grid(musicFit.holdAdjustMs);
  if (blackBeat !== undefined && hold !== 0) {
    const after = blackBeat.startMs + blackBeat.durationMs;
    blackBeat.durationMs += hold;
    for (const v of visual.segments) if (v !== blackBeat && v.startMs >= after) v.startMs += hold;
    for (const sp of speech) if (sp.startMs >= after) sp.startMs += hold;
    for (const pr of prompts) if (pr.startMs >= after) pr.startMs += hold;
  }
  if (musicFit.note !== undefined) notes.push(musicFit.note);

  const edl: EDL = {
    version: "1.0",
    projectId: input.projectId,
    templateId: template.id,
    templateVersion: template.version,
    fps: 30,
    totalDurationMs: visual.endMs + hold,
    audio: {
      musicTrackId: input.track.id,
      musicStartMs: 0,
      musicGainDb: template.audioDefaults.musicGainDb,
      duckDb: template.audioDefaults.duckDb,
      beatGridMs: [...input.track.beatGridMs],
      // In at the title, out with the dedication (rule 10).
      musicInMs: title.startMs,
      musicOutMs: dedication.startMs + dedication.durationMs,
      ...(musicFit.edits.length > 0
        ? { musicEdits: musicFit.edits.map((e) => ({ atMs: e.atMs, toMs: e.toMs, crossfadeMs: e.crossfadeMs })) }
        : {}),
    },
    visualSegments: visual.segments,
    promptSegments: [...prompts].sort((x, y) => x.startMs - y.startMs),
    speechSegments: speech,
  };

  for (const note of unusedAssetNotes(input, edl)) notes.push(note);
  return { edl, notes };
};

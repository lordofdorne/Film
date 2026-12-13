import type { EDL, QuestionPromptSegment, SpeechSegment } from "@film/edl";
import { questionTextKey } from "@film/templates";

import type { ComposeInput, ComposeResult, IngestedAnswer, SpeechRun, StillAsset } from "../material.js";
import { findAsk, type Ask } from "../ask.js";
import { framingLadder, planCoverage, type CoverInsert, type EmphasisWindow } from "../coverage.js";
import { fitMusic } from "../music.js";
import { bestStart } from "../footage.js";
import { shapeAnswer, sharesFor } from "../shaping.js";
import { alignToRuns, captionsWithin, timedWordsOf } from "../words.js";
import { READING_BASE_MS, READING_MS_PER_WORD, questionTextOf, grid, gridDown, clamp, openingWords, distributeWords, findPhrase, VisualTimeline, unusedAssetNotes } from "../toolkit.js";

/**
 * The life-advice film: somebody's answers to ten questions, opened on a
 * candid moment and their greatest lesson, closed on what they would say to
 * whoever watches.
 *
 * Moved here unchanged from the pipeline's compose stage in Phase 9, Block 1.
 * The beats below are this film type's and no other's — the order of the
 * moments, which question feeds each one, which photographs go where. Shared
 * craft lives in `../toolkit.ts`; what is here is judgement about this film.
 */
export const editLifeAdvice = (input: ComposeInput): ComposeResult => {
  const { template } = input;
  const editing = template.editing as {
    preRollHandleMs: number;
    postRollHandleMs: number;
    crossfadeMs: number;
    fadeMs: number;
    photoHoldMs: { min: number; max: number };
    brollMs: { min: number; max: number };
    openingContextMs: { min: number; max: number };
    adaptiveSpeechMs: { lean: number; rich: number };
    minSubjectVisibleBeforeInsertMs: number;
    returnToSubjectBeforeAnswerEndsMs: number;
  };

  const notes: string[] = [];

  /**
   * How much the person actually said, and how much room the pictures get
   * because of it.
   *
   * Every range in `editing` — photo holds, b-roll, the opening — used to be
   * read as its minimum and nothing else, so a film built from twenty minutes
   * of answers was cut exactly as tightly as one built from ninety seconds.
   * The template declared elasticity that compose never used.
   *
   * `fit` is that elasticity, driven by the one thing we cannot control and
   * must not assume: how long people talk for. Near 0 the film is brisk and
   * every hold is its shortest; near 1 it breathes. It is measured before any
   * beat is laid out, so every duration below is decided by the same number
   * and the film is proportionate to itself rather than to a target somebody
   * else's footage suggested.
   *
   * It does NOT stretch a short film to look like a long one. Padding thin
   * material with slow photographs makes it feel thin AND slow; a two-minute
   * film should be a good two-minute film.
   */
  const speechMs = input.answers.reduce((total, a) => {
    const first = a.runs[0];
    const last = a.runs[a.runs.length - 1];
    return first === undefined || last === undefined ? total : total + (last.endMs - first.startMs);
  }, 0);

  const { lean, rich } = editing.adaptiveSpeechMs;
  const fit = rich <= lean ? 0 : clamp((speechMs - lean) / (rich - lean), 0, 1);

  /** A duration from one of the template's declared ranges, at this film's fit. */
  const flex = (range: { min: number; max: number }): number =>
    grid(range.min + (range.max - range.min) * fit);

  /**
   * When somebody asked the questions, each take opens with their ask. It is
   * taken out of the answer here, before anything measures or shapes it, and
   * kept to be heard over the picture (`asks`). Where no ask can be found
   * the answer is left whole and the question goes on screen, as for anyone
   * who filmed alone.
   */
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
  const answer = (id: string): IngestedAnswer => {
    const found = byQuestion.get(id);
    if (found === undefined) throw new Error(`no ingested answer for question "${id}"`);
    return found;
  };
  /**
   * How long a question card stays up: enough to read it, no longer.
   *
   * Derived from the question's own length rather than fixed, because "What
   * have you learned about love?" and "What would you like to say to whoever
   * watches this?" are not the same read. Clamped to the template's range so a
   * pathological question cannot stall the film.
   *
   * Deliberately outside the adaptive-length system. Every other duration here
   * flexes with how much was said; reading speed does not, and a lean film
   * whose cards flashed past would be unreadable exactly when it is shortest.
   */
  const questionCardMs = (questionId: string): number => {
    const text = questionTextOf(template, questionId);
    const words = text.split(/\s+/).filter((w) => w.length > 0).length;
    const { min, max } = template.questionPrompt.cardMs;
    return grid(clamp(READING_BASE_MS + words * READING_MS_PER_WORD, min, max));
  };

  const still = (slotId: string): StillAsset => {
    const found = input.stills.find((s) => s.slotId === slotId);
    if (found === undefined) throw new Error(`no still supplied for slot "${slotId}"`);
    return found;
  };
  const broll = (slotId: string): string => {
    const found = input.brollAssetIds[slotId];
    if (found === undefined) throw new Error(`no b-roll supplied for slot "${slotId}"`);
    return found;
  };

  /**
   * A source window that the clip actually contains.
   *
   * Compose used to cut b-roll as though every clip were long enough for the
   * beat it was filling — the opening asked for 1000–5000ms, the inserts for
   * 1500–5500ms. The template asks for ten seconds and the fixtures oblige,
   * so nothing caught it; the first person to film their own ten seconds
   * filmed one and a half, and the EDL failed validation with
   * SOURCE_RANGE_OUTSIDE_ASSET — which names the segment and not the clip.
   *
   * Backing the start off toward zero before shortening is deliberate: a short
   * clip is usually short because somebody stopped recording early, not
   * because it starts late, so the interesting part is at the front.
   *
   * Returns nothing when even the floor cannot be met, and the caller decides
   * what a film does without that shot.
   */
  const sourceWindow = (
    assetId: string,
    wantInMs: number,
    wantDurationMs: number,
    floorMs: number,
  ): { readonly inMs: number; readonly durationMs: number } | undefined => {
    const available = input.assetDurationMs[assetId];
    // Unknown duration: ingest records one for every video, so this is a
    // fixture or a bug. Behave as before rather than silently dropping a shot.
    if (available === undefined || available <= 0) {
      return { inMs: wantInMs, durationMs: wantDurationMs };
    }

    // gridDown, never grid: a 2667ms clip rounded to 2700 overran its own end
    // by 33ms — the very failure this function exists to prevent, put back by
    // the rounding inside the fix. Caught by testing a real clip length.
    const inMs = gridDown(Math.max(0, Math.min(wantInMs, available - wantDurationMs)));
    const durationMs = gridDown(Math.min(wantDurationMs, available - inMs));
    return durationMs < floorMs ? undefined : { inMs, durationMs };
  };

  const visual = new VisualTimeline();
  const speech: SpeechSegment[] = [];
  const prompts: QuestionPromptSegment[] = [];

  /** A clip's own sound, against the answers' normalised level. */
  const CLIP_SOUND_DB = (template.editing["clipSoundGainDb"] as number | undefined) ?? -6;
  const PRE = editing.preRollHandleMs;
  const POST = editing.postRollHandleMs;
  const CUT = { type: "cut", durationMs: 0 } as const;
  const XFADE = { type: "crossfade", durationMs: editing.crossfadeMs } as const;
  const FADE = { type: "fade", durationMs: editing.fadeMs } as const;

  /**
   * The slots the template says a film is wrong without.
   *
   * Read here so the beat planner can tell a preference from a requirement:
   * a shot that is merely shorter than we would like still has to appear.
   */
  const conformance = template.conformance as {
    requiredPhotoSlotIds: readonly string[];
    requiredVideoSlotIds: readonly string[];
  };
  const requiredSlotIds = new Set([
    ...conformance.requiredPhotoSlotIds,
    ...conformance.requiredVideoSlotIds,
  ]);

  /**
   * Put a required shot on screen on its own, when it could not be woven into
   * an answer. Returns false only when there is genuinely nothing to show,
   * which is a missing REQUIRED slot and rightly fails validation later.
   */
  const placeRequiredSlot = (
    insert: { readonly kind: "photo" | "broll"; readonly slotId: string },
    id: string,
  ): boolean => {
    if (insert.kind === "photo") {
      const s = input.stills.find((x) => x.slotId === insert.slotId);
      if (s === undefined) return false;
      visual.push({
        id,
        kind: "photo",
        durationMs: flex(editing.photoHoldMs),
        transitionIn: XFADE,
        assetId: s.assetId,
        slotId: s.slotId,
        focalPoint: { x: 0.5, y: 0.45 },
        motion: "in",
        intensity: 0.2,
        entry: "cut",
      });
      return true;
    }

    const assetId = input.brollAssetIds[insert.slotId];
    if (assetId === undefined) return false;
    // A second is the floor below which a cut is a flinch rather than a shot.
    const shot = sourceWindow(assetId, 0, flex(editing.brollMs), 1000);
    if (shot === undefined) return false;
    visual.push({
      id,
      kind: "broll",
      durationMs: shot.durationMs,
      transitionIn: XFADE,
      assetId,
      slotId: insert.slotId,
      sourceInMs: shot.inMs,
      sourceOutMs: shot.inMs + shot.durationMs,
    });
    return true;
  };

  /* ── 1. opening context: b-roll under the opening line ─────────────── */
  const WANTED_OPENING_MS = flex(editing.openingContextMs);
  const openAsset = broll("video_personality");
  /**
   * As much of the opening as the clip can carry, down to a second. A short
   * opening is a small compromise; a film that will not compose is not.
   */
  const open =
    sourceWindow(openAsset, 1000, WANTED_OPENING_MS, 1000) ??
    sourceWindow(openAsset, 0, WANTED_OPENING_MS, 0) ??
    { inMs: 0, durationMs: WANTED_OPENING_MS };
  const OPENING_MS = open.durationMs;
  if (OPENING_MS < WANTED_OPENING_MS) {
    notes.push(
      `the opening clip is only ${String(OPENING_MS)}ms; the film opens on what there is`,
    );
  }
  /**
   * The candid open is heard as well as seen (spec §12.3: somebody settling
   * in, a laugh, a "is it on?"). The voice it would clash with is the cold
   * open's, which starts after it, on a cut — so the sound is never under
   * anyone talking.
   */
  const CLIP_SOUND = { gainDb: CLIP_SOUND_DB } as const;
  visual.push({
    id: "v_open",
    kind: "broll",
    durationMs: OPENING_MS,
    transitionIn: CUT,
    overlayTextKey: "opening",
    assetId: openAsset,
    slotId: "video_personality",
    sourceInMs: open.inMs,
    sourceOutMs: open.inMs + OPENING_MS,
    sound: CLIP_SOUND,
  });

  /* ── 2. cold open ──────────────────────────────────────────────────── */
  const lesson = answer("greatest_lesson");
  const coldRun = lesson.runs[0];
  if (coldRun === undefined) throw new Error("greatest_lesson has no speech");

  // The main title must land on the track's title cue, so the cold open's
  // PICTURE is stretched to fill the gap using the pause the speaker left.
  // Speech is not moved to satisfy music; only the hold after it is.
  const coldVisualDur = grid(
    clamp(input.track.cues.titleMs - OPENING_MS, 2000, lesson.durationMs - coldRun.startMs + PRE),
  );
  const coldSourceIn = grid(Math.max(0, coldRun.startMs - PRE));
  // A cut, not a crossfade: the reference never dissolves picture into
  // picture, and the candid open's own sound must end before the voice starts.
  const coldStart = visual.endMs;
  visual.push({
    id: "v_cold_open",
    kind: "interview",
    durationMs: coldVisualDur,
    transitionIn: CUT,
    assetId: lesson.assetId,
    sourceInMs: coldSourceIn,
    sourceOutMs: coldSourceIn + coldVisualDur,
    scale: 1,
  });

  const coldSpeechStart = grid(coldStart + (coldRun.startMs - coldSourceIn));
  // Capped at the take's end, like every source range (see `speechDur`).
  const coldSpeechDur = Math.min(
    grid(coldRun.endMs - coldRun.startMs),
    gridDown(lesson.durationMs) - grid(coldRun.startMs),
  );
  /**
   * The cold open's words, and a fallback that is not optional.
   *
   * `coldOpen` is a human choice — the phrase somebody picked to open the film
   * with — and intake types it in. Nothing in the browser does, and neither
   * does transcription: it produces what was said, not which part of it is the
   * hook. So for every film a customer makes themselves, this was empty, and
   * an empty caption list fails the EDL schema at `speechSegments.0.captions`
   * — a permanent compose failure with no hint that a missing OPTIONAL field
   * caused it.
   *
   * The fallback is the opening of the answer itself, which is what the
   * picture is showing anyway: this segment plays the first speech run of
   * "the greatest lesson", so the words on screen should be the words spoken
   * in that run. Sized by the same proportion `distributeWords` would use, so
   * the captions do not run past the end of the run.
   */
  const coldWords =
    lesson.coldOpen === undefined
      ? openingWords(lesson.spoken, lesson.runs)
      : lesson.coldOpen.split(/\s+/).filter((w) => w.length > 0);
  /**
   * With timed words and nobody's choice of phrase, the words on screen are
   * the words actually spoken in that first run — not a share of the answer
   * sized to its length, which could end a word early or late.
   */
  const lessonTimed = timedWordsOf(lesson);
  const timedCold =
    lesson.coldOpen === undefined && lessonTimed !== undefined
      ? captionsWithin(
          alignToRuns(lessonTimed, lesson.runs),
          coldRun.startMs,
          coldRun.endMs,
          coldRun.startMs,
          coldSpeechDur,
        )
      : [];
  speech.push({
    id: "s_cold_open",
    questionId: lesson.questionId,
    assetId: lesson.assetId,
    startMs: coldSpeechStart,
    durationMs: coldSpeechDur,
    sourceInMs: grid(coldRun.startMs),
    sourceOutMs: grid(coldRun.startMs) + coldSpeechDur,
    captions:
      timedCold.length > 0
        ? timedCold
        : distributeWords(coldWords, [coldRun], coldRun.startMs, coldSpeechDur),
  });

  /* ── 3. main title, on the cue ─────────────────────────────────────── */
  visual.push({
    id: "v_main_title",
    kind: "title",
    durationMs: 5000,
    transitionIn: FADE,
    textKey: "mainTitle",
    reveal: "sequential",
  });

  /* ── answer beats ──────────────────────────────────────────────────── */
  type InsertPlan =
    | { kind: "photo"; slotId: string; motion: "in" | "out" | "panLeft" | "panRight"; entry: "cut" | "insetExpand" }
    | { kind: "broll"; slotId: string };

  type BeatOptions = {
    runs?: readonly SpeechRun[];
    insert?: InsertPlan;
    transitionIn?: { type: "cut" | "crossfade" | "fade"; durationMs: number };
    idSuffix?: string;
    /** Speech this beat may use, when the answer's share is partly spent
     *  elsewhere (the greatest lesson's cold open). */
    budgetMs?: number;
  };

  /** The framings each take can carry (spec §12): by its resolution. */
  const allowedScales = (template.editing["interviewScales"] as readonly number[] | undefined) ?? [1];
  const maxUpscale = (template.editing["maxInterviewUpscaleRatio"] as number | undefined) ?? 1.15;
  const frame = input.frame ?? { width: 1440, height: 1080 };
  const ladderFor = (assetId: string) =>
    framingLadder(allowedScales, maxUpscale, input.assetSize?.[assetId], frame);

  const ENDS_SENTENCE = /[.?!]["'”’)]*$/;
  /** A gap this long between two words is measured silence: a framing can change there. */
  const SENTENCE_GAP_MS = 200;
  /** An emphasis shot shorter than this would be a flinch, so its framing is held at least this long. */
  const MIN_EMPHASIS_MS = 1_500;
  /** After a heard question, the answer's speech starts at least this long after the ask ends. */
  const ASK_HANDLE_MS = 300;

  /**
   * One answer on screen: its question (a card, or the ask heard over the
   * picture), its pieces of take laid end to end, the cover over its trims,
   * its captions.
   *
   * Until Block 4 each piece of a shaped answer was placed on its own and
   * given the next punch-in, so every trim was a punch; b-roll went 42% of
   * the way into one piece whether or not a trim was nearby. Now the whole
   * answer is laid out at once and `planCoverage` decides what hides each
   * trim: cover first, then a change of framing, and a jump cut only where
   * nothing else can (spec §12).
   */
  const placeAnswer = (
    questionId: string,
    pieceRuns: readonly (readonly SpeechRun[])[],
    options: BeatOptions & { card?: boolean } = {},
  ): void => {
    const a = answer(questionId);
    const suffix = options.idSuffix ?? "";
    const ask = options.card === false ? undefined : asks.get(questionId);

    /** One stretch of the take, in source time, and where it sits in the answer. */
    type Piece = {
      readonly runs: readonly SpeechRun[];
      readonly speechStart: number;
      readonly speechEnd: number;
      sourceIn: number;
      sourceOut: number;
      at: number;
      /** The heard question's stretch: picture, but no answer on it. */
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
          /**
           * Never past the end of the take: `grid` used to round a capped
           * value back UP past the duration it had just been capped to.
           */
          sourceOut: Math.min(grid(speechEnd + POST), gridDown(a.durationMs)),
          at: 0,
        };
      });
    if (pieces.length === 0) {
      notes.push(`skipped "${questionId}": no speech detected`);
      return;
    }

    /**
     * The ask, heard: the picture starts on the subject listening to it. With
     * a real pause before the answer it is one stretch of take; when the asker
     * runs straight into the answer, it is its own stretch, so the answer can
     * start a breath later, and the trim is hidden like any other.
     */
    let askPrompt: { readonly sourceIn: number; readonly sourceOut: number } | undefined;
    if (ask !== undefined) {
      const first = pieces[0];
      const askIn = gridDown(ask.words[0]?.startMs ?? ask.endMs);
      const askOut = Math.ceil(ask.endMs / 100) * 100;
      askPrompt = { sourceIn: askIn, sourceOut: askOut };
      if (first !== undefined && first.speechStart - askOut >= ASK_HANDLE_MS) {
        first.sourceIn = gridDown(Math.max(0, askIn - PRE));
      } else if (first !== undefined) {
        pieces.unshift({
          runs: [],
          speechStart: askIn,
          speechEnd: askOut,
          sourceIn: gridDown(Math.max(0, askIn - PRE)),
          sourceOut: askOut,
          at: 0,
          askOnly: true,
        });
        first.sourceIn = Math.min(first.sourceIn, gridDown(first.speechStart - ASK_HANDLE_MS));
      }
    }

    // Handles must not run into the next stretch's.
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

    /**
     * The question, on a card of its own, before the answer — unless it is
     * heard. See the history in git: the card replaced text held over the
     * previous shot, which was dropped whenever there was no quiet tail.
     */
    if (ask === undefined && options.card !== false && input.promptQuestionIds.includes(questionId)) {
      visual.push({
        id: `v_card_${questionId}${suffix}`,
        kind: "black",
        durationMs: questionCardMs(questionId),
        transitionIn: FADE,
        textKey: questionTextKey(questionId),
        textStyle: "question",
      });
    }

    const transitionIn = options.transitionIn ?? CUT;
    const beatStart = visual.endMs - transitionIn.durationMs;
    /** Where in the take the picture is, at an answer-relative time. */
    const pieceAt = (t: number): Piece =>
      [...pieces].reverse().find((p) => p.at <= t) ?? (pieces[0] as Piece);

    if (askPrompt !== undefined && ask !== undefined) {
      const host = pieces.find((p) => p.sourceIn <= askPrompt.sourceIn && p.sourceOut >= askPrompt.sourceOut) ?? pieces[0];
      if (host !== undefined) {
        const durationMs = askPrompt.sourceOut - askPrompt.sourceIn;
        prompts.push({
          id: `p_${questionId}${suffix}`,
          questionId,
          mode: "live-interviewer",
          startMs: beatStart + host.at + (askPrompt.sourceIn - host.sourceIn),
          durationMs,
          assetId: a.assetId,
          sourceInMs: askPrompt.sourceIn,
          sourceOutMs: askPrompt.sourceOut,
          captions: ask.words.map((w) => ({
            text: w.text,
            startMs: Math.max(0, w.startMs - askPrompt.sourceIn),
            endMs: Math.min(durationMs, Math.max(w.endMs - askPrompt.sourceIn, w.startMs - askPrompt.sourceIn + 1)),
          })),
        });
      }
    }

    /* The answer's speech, one segment per stretch, lip-synced to it. */
    const timed = timedWordsOf(a);
    const aligned = timed === undefined ? undefined : alignToRuns(timed, a.runs);
    const emphasis: EmphasisWindow[] = [];
    let emphasisUsed = false;
    pieces.forEach((p, i) => {
      if (p.askOnly === true) return;
      const speechStartMs = grid(beatStart + p.at + (p.speechStart - p.sourceIn));
      /** Never past the end of the take: two round-ups together overshot it. */
      const speechDur = Math.min(grid(p.speechEnd - p.speechStart), gridDown(a.durationMs) - grid(p.speechStart));
      const timedCaptions =
        aligned === undefined ? [] : captionsWithin(aligned, p.speechStart, p.speechEnd, p.speechStart, speechDur);
      const words =
        timedCaptions.length > 0
          ? timedCaptions.map((c) => c.text)
          : a.spoken.split(/\s+/).filter((w) => w.length > 0);
      const captions =
        timedCaptions.length > 0 ? timedCaptions : distributeWords(words, p.runs, p.speechStart, speechDur);

      const found = emphasisUsed || a.emphasis === undefined ? undefined : findPhrase(words, a.emphasis.phrase);
      if (found !== undefined) {
        emphasisUsed = true;
        const from = captions[found.startWord]?.startMs ?? 0;
        const to = captions[found.endWord]?.endMs ?? from;
        const startMs = grid(speechStartMs - beatStart + from);
        emphasis.push({ startMs, endMs: Math.max(grid(speechStartMs - beatStart + to), startMs + MIN_EMPHASIS_MS) });
      }

      const pieceSuffix = pieces.filter((x) => x.askOnly !== true).length > 1 ? `_${String(i + 1)}` : "";
      speech.push({
        id: `s_${questionId}${suffix}${pieceSuffix}`,
        questionId,
        assetId: a.assetId,
        startMs: speechStartMs,
        durationMs: speechDur,
        sourceInMs: grid(p.speechStart),
        sourceOutMs: grid(p.speechStart) + speechDur,
        captions,
        ...(found !== undefined && a.emphasis !== undefined
          ? { emphasis: { ...found, tone: a.emphasis.tone } }
          : {}),
      });
    });
    if (a.emphasis !== undefined && !emphasisUsed) {
      notes.push(`emphasis phrase not found in "${questionId}" spoken text; no emphasis applied`);
    }

    /* The trims, and where a framing may change: sentence ends in silence. */
    const joins = pieces.slice(1).map((p, i) => {
      const before = pieces[i];
      const lastWord = aligned
        ?.filter((w) => w.endMs <= (before?.speechEnd ?? 0) + 50)
        .at(-1);
      return {
        atMs: p.at,
        sentence: before?.askOnly === true || lastWord === undefined || ENDS_SENTENCE.test(lastWord.text),
      };
    });
    const toAnswerTime = (p: Piece, sourceMs: number): number => p.at + (sourceMs - p.sourceIn);
    const sentenceEnds: number[] = [];
    for (const p of pieces) {
      if (p.askOnly === true) continue;
      if (aligned !== undefined) {
        const inside = aligned.filter((w) => w.startMs >= p.speechStart - 1 && w.endMs <= p.speechEnd + 1);
        inside.forEach((w, k) => {
          const next = inside[k + 1];
          if (next === undefined || !ENDS_SENTENCE.test(w.text)) return;
          if (next.startMs - w.endMs < SENTENCE_GAP_MS) return;
          sentenceEnds.push(toAnswerTime(p, (w.endMs + next.startMs) / 2));
        });
      } else {
        // No word times: the gaps between measured stretches of speech.
        p.runs.slice(1).forEach((r, k) => {
          const prev = p.runs[k];
          if (prev !== undefined) sentenceEnds.push(toAnswerTime(p, (prev.endMs + r.startMs) / 2));
        });
      }
    }

    /* The cover this answer was given, if there is any to give. */
    const wantedInsertDur =
      options.insert === undefined
        ? 0
        : grid(
            options.insert.kind === "photo"
              ? flex(editing.photoHoldMs) + 1000
              : flex(editing.brollMs) + 2000,
          );
    /**
     * How much of the b-roll clip there actually is, decided before the cover
     * is placed: a clip that cannot fill `brollMs.min` is not used at all — a
     * one-second cutaway is not a shorter version of that shot, it is a flinch.
     */
    const brollShot =
      options.insert === undefined || options.insert.kind === "photo"
        ? undefined
        : (() => {
            const assetId = input.brollAssetIds[options.insert.slotId];
            if (assetId === undefined) return undefined;
            const start = bestStart(input.footageScores?.[assetId], 1500, wantedInsertDur, 0,
              input.assetDurationMs[assetId] ?? 0);
            return sourceWindow(assetId, start, wantedInsertDur, editing.brollMs.min);
          })();
    /**
     * An insert whose slot is empty is not an error: `video_environment` and
     * `keepsake` are optional in the template, and a film must survive them.
     */
    const haveMedia =
      options.insert === undefined
        ? false
        : options.insert.kind === "photo"
          ? input.stills.some((s) => s.slotId === options.insert?.slotId)
          : brollShot !== undefined;
    const cover: CoverInsert[] =
      options.insert !== undefined && haveMedia
        ? [
            {
              id: "insert",
              durationMs: options.insert.kind === "broll" ? (brollShot?.durationMs ?? wantedInsertDur) : wantedInsertDur,
              minMs: options.insert.kind === "broll" ? editing.brollMs.min : editing.photoHoldMs.min,
            },
          ]
        : [];

    // Neighbouring answers from different takes should not cut at the same framing.
    const previousShot = visual.segments[visual.segments.length - 1];
    const plan = planCoverage({
      durationMs: total,
      joins,
      sentenceEnds,
      inserts: cover,
      emphasis,
      ladder: ladderFor(a.assetId),
      subjectFirstMs: editing.minSubjectVisibleBeforeInsertMs,
      subjectLastMs: editing.returnToSubjectBeforeAnswerEndsMs,
      startTight: previousShot?.kind === "interview" && previousShot.scale === 1,
    });
    for (const note of plan.notes) notes.push(`"${questionId}": ${note}`);
    if (plan.covered + plan.reframed + plan.jumpCuts > 0) {
      notes.push(
        `"${questionId}": ${String(joins.length)} trim(s): ${String(plan.covered)} covered, ` +
          `${String(plan.reframed)} reframed, ${String(plan.jumpCuts)} jump cut(s)`,
      );
    }

    plan.shots.forEach((shot, k) => {
      const id = `v_${questionId}${suffix}_${String(k + 1)}`;
      const tIn = k === 0 ? transitionIn : CUT;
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
        });
        return;
      }
      const insert = options.insert;
      if (insert === undefined) return;
      if (insert.kind === "photo") {
        const st = still(insert.slotId);
        visual.push({
          id,
          kind: "photo",
          durationMs: shot.durationMs,
          transitionIn: tIn,
          assetId: st.assetId,
          slotId: st.slotId,
          focalPoint: { x: 0.5, y: 0.42 },
          motion: insert.motion,
          intensity: 0.35,
          entry: insert.entry,
        });
      } else {
        const inMs = brollShot?.inMs ?? 1500;
        visual.push({
          id,
          kind: "broll",
          durationMs: shot.durationMs,
          transitionIn: tIn,
          assetId: broll(insert.slotId),
          slotId: insert.slotId,
          sourceInMs: inMs,
          sourceOutMs: inMs + shot.durationMs,
        });
      }
    });

    if (options.insert !== undefined && (!haveMedia || plan.unplaced.length > 0)) {
      const slotId = options.insert.slotId;
      notes.push(
        !haveMedia
          ? input.brollAssetIds[slotId] === undefined && !input.stills.some((st) => st.slotId === slotId)
            ? `nothing in slot "${slotId}"; "${questionId}" stays on the subject`
            : `the clip in "${slotId}" is too short to cut to; "${questionId}" stays on the subject`
          : `"${questionId}" too short (${String(total)}ms) for an insert; kept on the subject`,
      );
      /**
       * A slot the template REQUIRES gets its own beat rather than being
       * lost; here rather than at the end, so a recovered photograph cannot
       * stack up against the closing stills and break `maxConsecutivePhotos`.
       */
      if (requiredSlotIds.has(slotId) && placeRequiredSlot(options.insert, `v_${questionId}${suffix}_required`)) {
        notes.push(`"${slotId}" is required, so it gets a beat of its own`);
      }
    }
  };

  /** Every answer's share, shrunk to fit when an optional one was given. */
  const shares = sharesFor(
    template,
    new Set(input.answers.filter((a) => a.runs.length > 0).map((a) => a.questionId)),
  );

  /**
   * An answer, fitted to its share of the film.
   *
   * Within its share — or with no word times to shape by — it is one stretch
   * of take. Over its share it is shaped (`shapeAnswer`): long pauses out,
   * then the strongest whole sentences kept, and each kept stretch becomes a
   * piece of the same answer, its trims hidden by `placeAnswer`.
   */
  const addAnswerBeat = (questionId: string, options: BeatOptions = {}): void => {
    const a = answer(questionId);
    const share = shares.get(questionId);
    const timed = timedWordsOf(a);
    const runs = options.runs ?? a.runs;
    const first = runs[0];
    const last = runs[runs.length - 1];
    if (share === undefined || timed === undefined || first === undefined || last === undefined) {
      placeAnswer(questionId, [runs], options);
      return;
    }

    const words = alignToRuns(timed, a.runs).filter((w) => {
      const middle = (w.startMs + w.endMs) / 2;
      return middle >= first.startMs && middle <= last.endMs;
    });
    const budgetMs = options.budgetMs ?? share;
    const shaped = shapeAnswer(words, budgetMs, a.emphasis?.phrase, a.keep);
    if (shaped.untouched || shaped.spans.length === 0) {
      placeAnswer(questionId, [runs], options);
      return;
    }

    // The measured speech inside each kept stretch: its runs, clipped to it.
    const pieceRuns = shaped.spans.map((span) =>
      runs
        .filter((r) => r.endMs > span.startMs && r.startMs < span.endMs)
        .map((r) => ({ startMs: Math.max(r.startMs, span.startMs), endMs: Math.min(r.endMs, span.endMs) })),
    );
    placeAnswer(questionId, pieceRuns, options);

    const seconds = (ms: number): string => `${String(Math.round(ms / 1000))} s`;
    notes.push(
      shaped.keptUnits === shaped.units
        ? `"${questionId}": ${seconds(shaped.spokenMs)} tightened to ${seconds(shaped.keptMs)} by taking out long pauses; every word kept`
        : `"${questionId}": ${seconds(shaped.spokenMs)} shaped to ${seconds(shaped.keptMs)} (share ${seconds(budgetMs)}): kept ${String(shaped.keptUnits)} of ${String(shaped.units)} sentences`,
    );
  };

  /* ── 4. identity ───────────────────────────────────────────────────── */
  addAnswerBeat("identity_name", { transitionIn: FADE });
  addAnswerBeat("identity_age");
  addAnswerBeat("identity_birth_year");

  /* ── 5-10. the body ────────────────────────────────────────────────── */
  addAnswerBeat("longevity", {
    insert: { kind: "photo", slotId: "photo_early", motion: "in", entry: "insetExpand" },
  });
  addAnswerBeat("greatest_lesson", {
    runs: lesson.runs.slice(1),
    // The cold open is the first part of this answer's share.
    budgetMs: Math.max(0, (shares.get("greatest_lesson") ?? 0) - (coldRun.endMs - coldRun.startMs)),
    idSuffix: "_main",
    insert: { kind: "broll", slotId: "video_group" },
  });
  addAnswerBeat("advice_for_young_people", {
    insert: { kind: "photo", slotId: "photo_personality", motion: "panRight", entry: "cut" },
  });
  addAnswerBeat("meaning_of_group", {
    insert: { kind: "photo", slotId: "photo_group", motion: "out", entry: "insetExpand" },
  });
  addAnswerBeat("love_lesson", {
    insert: { kind: "broll", slotId: "video_environment" },
  });
  addAnswerBeat("closing_message");

  /* ── 11. keepsake, then the group photo ────────────────────────────── */
  /**
   * The keepsake is optional, and the closing sequence has to survive without
   * it. This called `still("keepsake")` and threw — so a customer who skipped
   * the card the hub had marked "optional" got a film that failed to compose,
   * hours later, with no way to connect the two.
   *
   * Skipped rather than substituted: the group photo that follows is the real
   * ending, and an object nobody chose would be worse than no object.
   *
   * It may be a PHOTOGRAPH OR A CLIP, and that is the whole of the second bug
   * here. The template declares `accepts: ["photo", "video"]` for this slot and
   * the step sheet duly offers "Take a video" — but compose sorts a video into
   * `brollAssetIds` and this looked only in `stills`. So somebody who filmed
   * the object they were asked for got a green tick, a clean ingest, a film
   * that composed without a single warning, and no object in it. The worst
   * shape a bug can have in this product: they did exactly what was asked and
   * the result quietly lacked it.
   *
   * The clip gets the same slot in the rhythm as the photograph would, and as
   * much of it as there is, so the ending is the same length either way.
   */
  const keepsakeStill = input.stills.find((s) => s.slotId === "keepsake");
  const keepsakeClip = input.brollAssetIds["keepsake"];
  const KEEPSAKE_MS = flex(editing.photoHoldMs) + 600;
  const group = still("photo_group");

  if (keepsakeStill !== undefined) {
    visual.push({
      id: "v_keepsake",
      kind: "photo",
      durationMs: KEEPSAKE_MS,
      transitionIn: XFADE,
      assetId: keepsakeStill.assetId,
      slotId: keepsakeStill.slotId,
      focalPoint: { x: 0.5, y: 0.5 },
      motion: "still",
      intensity: 0,
      entry: "insetExpand",
    });
  } else if (keepsakeClip !== undefined) {
    // A second is the floor below which a cut is a flinch rather than a shot,
    // the same floor every other insert uses.
    const shot = sourceWindow(keepsakeClip, 0, KEEPSAKE_MS, 1000);
    // Heard: the keepsake being handed over, or held up and named. On a cut,
    // so the last answer's tail is not under it.
    const lastVoiceEnd = Math.max(0, ...speech.map((sp) => sp.startMs + sp.durationMs));
    const heard = visual.endMs >= lastVoiceEnd;
    if (shot === undefined) {
      notes.push(
        "the keepsake clip is too short to hold a beat; the film closes on the group photograph",
      );
    } else {
      visual.push({
        id: "v_keepsake",
        kind: "broll",
        durationMs: shot.durationMs,
        transitionIn: heard ? CUT : XFADE,
        assetId: keepsakeClip,
        slotId: "keepsake",
        sourceInMs: shot.inMs,
        sourceOutMs: shot.inMs + shot.durationMs,
        ...(heard ? { sound: { gainDb: CLIP_SOUND_DB } } : {}),
      });
    }
  } else {
    notes.push("no keepsake was added; the film closes on the group photograph");
  }
  visual.push({
    id: "v_group_still",
    kind: "photo",
    durationMs: flex(editing.photoHoldMs) + 600,
    transitionIn: XFADE,
    assetId: group.assetId,
    slotId: group.slotId,
    focalPoint: { x: 0.5, y: 0.5 },
    motion: "in",
    intensity: 0.25,
    entry: "cut",
  });

  /* ── 12. end title ─────────────────────────────────────────────────── */
  visual.push({
    id: "v_black_beat",
    kind: "black",
    durationMs: 2400,
    transitionIn: FADE,
  });
  visual.push({
    id: "v_end_title",
    kind: "title",
    durationMs: 5000,
    transitionIn: CUT,
    textKey: "endTitle",
    reveal: "sequential",
  });

  /* ── 13. optional bonus ────────────────────────────────────────────── */
  // Optional means a film without it: skipped, it is simply not here. This
  // used to place it regardless, and every film whose bonus was skipped —
  // as the hub invites — failed to compose.
  if (byQuestion.has("bonus_interviewer")) {
    addAnswerBeat("bonus_interviewer", { transitionIn: FADE });
  }

  /* ── 14. dedication ────────────────────────────────────────────────── */
  visual.push({
    id: "v_dedication",
    kind: "title",
    durationMs: 6000,
    transitionIn: FADE,
    textKey: "closing",
    reveal: "fade",
  });

  /**
   * The music's ending on the end title.
   *
   * Fitted once the whole film is laid out, because the track has to outlast
   * all of it. Whatever the music edit cannot make exact goes to the black
   * hold before the end title — 2.4 s, allowed between 1.2 and 4 — and
   * everything after the hold moves with it. With a temp bed, or a track
   * without an ending marked, nothing here changes anything.
   */
  const blackBeat = visual.segments.find((v) => v.id === "v_black_beat");
  const musicFit =
    blackBeat === undefined
      ? fitMusic(input.track, 0, 0, { shortenBy: 0, lengthenBy: 0 })
      : fitMusic(input.track, blackBeat.startMs + blackBeat.durationMs, visual.endMs, {
          shortenBy: 1_200,
          lengthenBy: 1_600,
        });
  const holdMs = blackBeat === undefined ? 0 : grid(musicFit.holdAdjustMs);
  if (blackBeat !== undefined && holdMs !== 0) {
    const after = blackBeat.startMs + blackBeat.durationMs;
    blackBeat.durationMs += holdMs;
    for (const v of visual.segments) if (v !== blackBeat && v.startMs >= after) v.startMs += holdMs;
    for (const sp of speech) if (sp.startMs >= after) sp.startMs += holdMs;
    for (const pr of prompts) if (pr.startMs >= after) pr.startMs += holdMs;
  }
  if (musicFit.note !== undefined) notes.push(musicFit.note);

  const totalDurationMs = visual.endMs + holdMs;
  const mainTitleStart = visual.segments.find((v) => v.id === "v_main_title")?.startMs;

  const edl: EDL = {
    version: "1.0",
    projectId: input.projectId,
    templateId: template.id,
    templateVersion: template.version,
    fps: 30,
    totalDurationMs,
    audio: {
      musicTrackId: input.track.id,
      musicStartMs: 0,
      musicGainDb: template.audioDefaults.musicGainDb,
      duckDb: template.audioDefaults.duckDb,
      beatGridMs: [...input.track.beatGridMs],
      // The bed comes in at the title (spec §7); it leaves with the film.
      ...(mainTitleStart !== undefined ? { musicInMs: mainTitleStart } : {}),
      ...(musicFit.edits.length > 0
        ? {
            musicEdits: musicFit.edits.map((e) => ({
              atMs: e.atMs,
              toMs: e.toMs,
              crossfadeMs: e.crossfadeMs,
            })),
          }
        : {}),
    },
    visualSegments: visual.segments,
    promptSegments: prompts,
    speechSegments: speech,
  };

  for (const note of unusedAssetNotes(input, edl)) notes.push(note);
  return { edl, notes };
};

import type { TemplateConformance } from "@film/edl";

import type { TakeLength } from "./take.js";

/**
 * A question's wording may vary with the subject. The condition is a tiny
 * fixed grammar ("subject.age >= 100"), evaluated by a parser — not by eval,
 * and not by anything that could grow into a general expression language.
 */
export type QuestionTextVariant = {
  readonly when: string;
  readonly text: string;
};

export type QuestionText =
  | string
  | { readonly default: string; readonly variants: readonly QuestionTextVariant[] };

/**
 * What to ask someone for, and how to get a good one.
 *
 * The film is only as good as what people give us, and what they give us
 * depends almost entirely on what we asked for. "Add a photo" gets a
 * screenshot; "Add a photo of the person from another time" gets the one from
 * 1974. This is the cheapest lever on output quality in the whole system, and
 * it costs a string.
 *
 * It lives here rather than in the web app for the same reason every other
 * template rule does: a second film type must ship its own walk-through
 * without a line of React changing.
 */
export type Guidance = {
  /**
   * Imperative, one line: the thing we want.
   *
   * Optional on a question, where the question's own wording is already the
   * ask and repeating it here would be two copies that can drift apart. Supply
   * it only when the on-screen ask must differ — or as the fallback when the
   * question's wording depends on a token the project may not have.
   */
  readonly ask?: string;
  /** How to get a good one. Shown under the ask, quieter. */
  readonly coaching?: string;
  /** Two or three. A short list is a suggestion; six is a form. */
  readonly examples?: readonly string[];
};

export type Question = {
  readonly id: string;
  readonly order: number;
  readonly text: QuestionText;
  /**
   * The same question worded with no tokens, for a film missing a detail
   * `text` needs. Without one, the question is left off the screen.
   */
  readonly textWithoutDetails?: string;
  readonly narrativeRole: string;
  readonly required: boolean;
  /** The question itself is the ask, so this is coaching for the person
   *  holding the camera. `guidance.ask` overrides the question wording only
   *  when the two must differ. */
  readonly guidance?: Guidance;
  /** An honest guess at how long this takes to give, including the retake
   *  somebody usually wants. Content, not code: the hub sums these to say how
   *  much is left, and a wrong number here is a lie on that screen. */
  readonly estimatedSeconds: number;
  /** How long a good answer to this is. The recording screen's timer is drawn
   *  from it, and recording stops at its `max`. Required: every answer is a
   *  recording. */
  readonly take: TakeLength;
  /**
   * The most of the film this answer gets, in seconds of speech. An answer
   * longer than this is shaped to fit (`@film/editors`, shaping.ts) — long
   * pauses out first, then its strongest whole sentences kept; a shorter one
   * is left exactly as it was said. Absent: never shaped.
   */
  readonly shareSeconds?: number;
  /**
   * What to ask next when the answer stalls: two or three short, warm
   * prompts ("Who taught you that?"). The recording screen shows the next one
   * when the speaker pauses, or while the take is still short of
   * `take.goodFrom`, so a fifteen-second answer becomes a minute without the
   * interviewer needing any skill.
   */
  readonly followUps?: readonly string[];
};

export type MediaSlot = {
  readonly id: string;
  readonly label: string;
  readonly required: boolean;
  readonly accepts?: readonly ("photo" | "video")[];
  readonly guidance?: Guidance;
  readonly estimatedSeconds: number;
  /** For a slot that can be filmed: how long a good clip is. Absent on a
   *  photo-only slot. */
  readonly take?: TakeLength;
};

/**
 * A typed answer the film needs — a name, an age, an address.
 *
 * These are steps in the walk-through, not a form on the way in. "What do you
 * call them?" is a card in the hub next to "Add a photo of the person from
 * another time"; one opens a text field and the other opens a camera, and both
 * are things the film needs. The wording lives here for the same reason all
 * guidance does: a second film type ships its own walk-through with no React
 * changing.
 */
export type DetailField = {
  /**
   * For `target: "subject"`, a SubjectData key; for `target: "project"`, a
   * key of the project's edit config. Written verbatim.
   */
  readonly id: string;
  readonly kind: "text" | "number" | "email" | "choice";
  /** For kind "choice": the answers, as buttons. `value` is what is stored. */
  readonly options?: readonly { readonly value: string; readonly label: string; readonly hint?: string }[];
  readonly required: boolean;
  /** `ask` is mandatory here — a typed field has no question wording to lean on. */
  readonly guidance: Guidance & { readonly ask: string };
  /**
   * Where the answer lands: the subject record, the project's owner, or the
   * project's edit config (a decision about how the film is cut, like whether
   * somebody asks the questions out loud).
   */
  readonly target: "subject" | "owner" | "project";
  /** For kind "number": the plausible range, inclusive. Content, not code —
   *  an age and a year need different bounds and the template knows which. */
  readonly min?: number;
  readonly max?: number;
  /**
   * Subject fields this answer also fills when they are still empty.
   *
   * How "Who is this film for?" satisfies `displayName` without a second
   * required card: most people call their grandmother what everyone calls her,
   * and the one who says "Nana" can still change it on the optional step.
   */
  readonly prefills?: readonly string[];
  readonly estimatedSeconds: number;
};

/** One thing the walk-through asks for, in the order it asks. */
export type CaptureStepRef =
  | { readonly kind: "question"; readonly questionId: string }
  | { readonly kind: "slot"; readonly slotId: string }
  | { readonly kind: "detail"; readonly fieldId: string };

/**
 * A run of steps that belong together, with a break between chapters.
 *
 * The break carries weight: the interview needs two people and one sitting,
 * while the photographs can be gathered on a sofa a week later. Nobody should
 * have to hold an elderly relative in a chair while someone hunts for a print.
 */
export type CaptureChapter = {
  readonly id: string;
  readonly title: string;
  readonly blurb: string;
  /**
   * What to have ready before the chapter starts, shown on its intro screen —
   * "somewhere quiet", "the photo albums". Short lines, a handful at most.
   * Optional: a chapter with nothing to set up simply shows none.
   */
  readonly prepare?: readonly string[];
  /**
   * A setup check on the chapter's intro, before its first recording: the
   * live camera with a framing outline, a light check, a sound meter and a
   * test sentence played back, and how the film wants the room set up. The
   * outline then stays on every recording in the chapter, so the framing
   * matches from answer to answer.
   */
  readonly setup?: SetupCheck;
  readonly steps: readonly CaptureStepRef[];
};

export type SetupCheck = {
  /** How to set the room up, a line each: the look the film is cut for. */
  readonly look: readonly string[];
  /** A sentence for them to say, recorded and played back as the sound check. */
  readonly testLine: string;
};

/** Where a structural beat gets its content. */
export type BeatSource =
  | { readonly kind: "title"; readonly textKey: string }
  | { readonly kind: "slot"; readonly slotId: string; readonly fallbackSlotId?: string }
  | {
      readonly kind: "question";
      readonly questionId: string;
      /** 2 marks a second, later excerpt of an answer already used earlier. */
      readonly range?: 1 | 2;
      readonly optional?: boolean;
    }
  | { readonly kind: "questions"; readonly questionIds: readonly string[] };

export type TextConfig = {
  readonly titleNoun: string;
  readonly keys: Readonly<Record<string, string>>;
  /** Used when the primary pattern has an unresolvable token. */
  readonly fallbacks: Readonly<Record<string, string>>;
};

/**
 * Which speech gets captions. `key-lines`: only the lines the editor marked on
 * each speech segment (`keyLines`), the reference film's way: about a third of
 * what is said, so the lines that are captioned carry weight.
 */
export type CaptionPolicy = "all-speech" | "interview-only" | "emphasis-only" | "key-lines";
export type QuestionPromptMode = "live-interviewer" | "recorded-interviewer" | "text-only";

/**
 * How a template introduces itself on the chooser, before anybody starts.
 *
 * Data, like everything else a customer reads: a second film type brings its
 * own pitch and the chooser draws it with no React changing. Optional, so a
 * template without one still gets a card — just a plainer one.
 */
export type TemplatePitch = {
  /** One or two sentences: what this film is. */
  readonly summary: string;
  /** Who it suits, in a phrase — "a grandparent, a parent, a mentor". */
  readonly bestFor: string;
  /** What somebody needs to have to hand before pressing Start. */
  readonly youWillNeed: readonly string[];
};

export type Template = {
  readonly id: string;
  readonly version: number;
  readonly displayName: string;
  /**
   * Which editor cuts this template's films (`@film/editors`).
   *
   * A name rather than a function so this package stays data, and so two
   * versions of a template can share an editor or part ways. Templates
   * describe the film; the editor is the judgement that makes one out of
   * whatever was actually recorded.
   */
  readonly editor: string;
  /**
   * Registered but not offered: the chooser skips it, so a version can be
   * built and tested before anyone records against it. Existing projects on
   * it still open.
   */
  readonly draft?: boolean;
  readonly pitch?: TemplatePitch;
  /**
   * How long a film comes out, from what has been recorded: `fixedSeconds`
   * for everything that is not an answer (titles, the open, photographs, the
   * ending), plus each answer's speech up to its `shareSeconds`. Lets the
   * capture screens say honestly how long the film is shaping up to be,
   * rather than promise a number. Absent: no prediction is shown.
   */
  readonly filmLength?: { readonly fixedSeconds: number };
  readonly formatIds: readonly string[];
  readonly defaultFormatId: string;
  readonly targetDurationMs: { readonly min: number; readonly max: number };
  readonly structure: readonly string[];
  readonly beatSources: Readonly<Record<string, BeatSource>>;
  readonly questions: readonly Question[];
  readonly questionPrompt: {
    readonly defaultMode: QuestionPromptMode;
    readonly supportedModes: readonly QuestionPromptMode[];
    /** Silence between the completed question treatment and the answer. */
    readonly answerGapMs: number;
    /**
     * How long a question card stays on screen, before and after reading time.
     *
     * A range rather than a number because a four-word question and a
     * ten-word one are not the same read. Deliberately NOT part of the
     * adaptive-length system: how fast somebody reads has nothing to do with
     * how much their grandmother said.
     */
    readonly cardMs: { readonly min: number; readonly max: number };
    /**
     * Narrative roles that get no card of their own.
     *
     * The introduction answers — name, age, year of birth — are already
     * summarised by the title card the film opens on, so putting "What is
     * your name?" on screen beforehand is asking a question the film has
     * just answered.
     */
    readonly omitCardForRoles: readonly string[];
  };
  readonly photoSlots: readonly MediaSlot[];
  readonly videoSlots: readonly MediaSlot[];
  readonly optionalSlots: readonly MediaSlot[];
  /** The typed answers this film needs, in the same shape as everything else
   *  the customer reads. */
  readonly details: readonly DetailField[];
  /**
   * The walk-through, as an explicit ordered list rather than one derived from
   * `questions[].order` plus the slot arrays.
   *
   * The order someone records in is a different concern from the order the
   * film cuts in, and it must be changeable without touching the film's
   * structure. The cost is that it can fall out of sync, which is what
   * `validateTemplate` checks.
   */
  readonly capture: { readonly chapters: readonly CaptureChapter[] };
  readonly text: TextConfig;
  readonly editing: Readonly<Record<string, unknown>>;
  readonly conformance: {
    readonly maxEmphasisPerFilm: number;
    /** How many highlights a film carries, and how long each is up. */
    readonly highlights?: { readonly max: number; readonly minMs: number; readonly maxMs: number };
    readonly maxConsecutivePhotos: number;
    readonly requiredPhotoSlotIds: readonly string[];
    readonly requiredVideoSlotIds: readonly string[];
  };
  readonly audioDefaults: {
    readonly musicGainDb: number;
    readonly duckDb: number;
    readonly duckAttackMs: number;
    readonly duckReleaseMs: number;
  };
  readonly styling: TemplateStyling;
  readonly musicOptions: readonly string[];
  readonly defaultMusicTrackId: string;
};

export type TextStyle = {
  readonly weight: number;
  /** Fraction of composition height, so type scales with format. */
  readonly sizeVh: number;
  readonly tracking: number;
  readonly fill: string;
};

export type TemplateStyling = {
  readonly fontFamily: string;
  readonly captionPolicy: CaptionPolicy;
  readonly caption: TextStyle & {
    readonly shadow: string;
    readonly maxLines: number;
    readonly bottomInsetVh: number;
  };
  readonly question: TextStyle & {
    readonly shadow: string;
    readonly revealFadeMs: number;
    /**
     * A question shown as a dip: the picture drops to `depth` black the
     * moment the question appears, holds for `holdMs`, then comes back up over
     * `fadeMs` while the question stays. The reference film's fourth question.
     */
    readonly dip?: { readonly depth: number; readonly holdMs: number; readonly fadeMs: number };
  };
  readonly title: TextStyle & {
    readonly background: string;
    readonly revealPerWordMs: number;
    readonly revealFadeMs: number;
    /**
     * The `finalWord` reveal: nothing for `revealDelayMs` after the cut, then
     * every word but the last fades in together over `revealFadeMs`, then the
     * last word over `finalWordFadeMs`. At the end of the text, the others
     * leave first and the last word lingers, over `exitMs` in all.
     */
    readonly finalWord?: {
      readonly revealDelayMs: number;
      readonly finalWordFadeMs: number;
      readonly exitMs: number;
    };
  };
  readonly overlay: TextStyle & { readonly shadow: string };
  readonly emphasis: Omit<TextStyle, "fill"> & {
    readonly toneFill: Readonly<Record<"funny" | "meaningful" | "surprising", string>>;
    readonly shadow: string;
    readonly riseMs: number;
    readonly holdScale: number;
  };
  /**
   * The highlights' type (`HighlightSchema` in @film/edl). On black the words
   * are `fill`; in the side bar and the caps band they are `ink` on `paper`.
   * The bar runs the frame's full height at one edge, `bar.widthFraction` of
   * the width; the band runs its full width from `band.top` to `band.bottom`
   * (fractions of the height), and its letter spacing widens from
   * `band.trackingFrom` to `band.trackingTo` (in ems) while it is up.
   * Absent: a plain default, so any template can carry highlights.
   */
  readonly highlight?: {
    readonly weight: number;
    readonly sizeVh: number;
    readonly tracking: number;
    readonly fill: string;
    readonly ink: string;
    readonly paper: string;
    readonly bar: { readonly widthFraction: number; readonly side: "left" | "right" };
    readonly band: {
      readonly top: number;
      readonly bottom: number;
      readonly trackingFrom: number;
      readonly trackingTo: number;
    };
  };
  /** How every picture in the film is coloured. Absent: shown as recorded. */
  readonly grade?: Grade;
  /**
   * Words spread across the line rather than set together, the reference's
   * type: a short line's words sit far apart across a measure that grows with
   * the word count, `min(max, base + perWord × words)` of the frame's width.
   * Lines of more than `maxWords` are set normally. Absent: set normally.
   */
  readonly spread?: {
    readonly base: number;
    readonly perWord: number;
    readonly max: number;
    readonly maxWords: number;
  };
};

/**
 * The film's look, applied to every interview take, clip and photograph.
 *
 * Each picture's measured tones (`levels`, from ingest: the luma of its
 * darkest and brightest tenth) are mapped onto `black` and `white`, so a flat
 * phone take and a contrasty photograph land in the same place. Its warmth is
 * matched the same way, partly; then a little less saturation, and darker
 * corners. Values are limited-range
 * luma codes (16 black, 235 white), the scale the reference was measured on.
 */
export type Grade = {
  /** Where each picture's darkest tenth should sit. */
  readonly black: number;
  /** Where its brightest tenth should sit. */
  readonly white: number;
  /**
   * The furthest a picture's contrast may be stretched or squeezed to get
   * there. A near-flat picture would otherwise be stretched into noise.
   */
  readonly maxStretch: number;
  /**
   * The colour cast, matched per picture like the tones: each picture's
   * measured warmth (mean V − mean U) is moved `strength` of the way to
   * `target`, through a red/blue balance never more than `maxGain` from
   * neutral. Partial on purpose: a daylight clip pulled all the way to a
   * lamplit room's warmth turns people orange.
   */
  readonly warmth: { readonly target: number; readonly strength: number; readonly maxGain: number };
  /** 1 leaves colour alone; below 1 takes some out. */
  readonly saturation: number;
  /** How much darker the corners are than the centre, 0 to 1. */
  readonly vignette: number;
};

/** Adapter: the slice of a template the EDL validator needs, as plain data. */
export const toConformance = (t: Template): TemplateConformance => ({
  templateId: t.id,
  templateVersion: t.version,
  maxEmphasisPerFilm: t.conformance.maxEmphasisPerFilm,
  ...(t.conformance.highlights !== undefined ? { highlights: t.conformance.highlights } : {}),
  maxConsecutivePhotos: t.conformance.maxConsecutivePhotos,
  requiredPhotoSlotIds: t.conformance.requiredPhotoSlotIds,
  requiredVideoSlotIds: t.conformance.requiredVideoSlotIds,
  questionIds: t.questions.map((q) => q.id),
  interviewScales: (t.editing["interviewScales"] as readonly number[] | undefined) ?? [1],
  ...(typeof t.editing["maxInterviewUpscaleRatio"] === "number"
    ? { maxInterviewUpscale: t.editing["maxInterviewUpscaleRatio"] }
    : {}),
  minPromptAnswerGapMs: t.questionPrompt.answerGapMs,
  targetDurationMs: t.targetDurationMs,
});

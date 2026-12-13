import type { EDL } from "@film/edl";
import type { Template } from "@film/templates";

/**
 * What an editor is given, and what it gives back.
 *
 * The same for every film type: what was recorded, as ingest and
 * transcription measured it, and the template that says what the film is.
 * Every editor takes this and returns an edit decision list — the one
 * document the preview, the render and approval all work from — so an editor
 * can change without anything downstream noticing.
 */

/** Where somebody was speaking in a take, as ingest measured it from the
 *  waveform. Milliseconds from the start of the ingested file. */
export type SpeechRun = { readonly startMs: number; readonly endMs: number };

/** One word as transcription heard it: its text, and when in the take.
 *  Milliseconds from the start of the ingested file. */
export type TimedWord = { readonly text: string; readonly startMs: number; readonly endMs: number };

/** Everything ingest learned about one recorded answer. */
export type IngestedAnswer = {
  readonly questionId: string;
  readonly assetId: string;
  readonly durationMs: number;
  /** Measured speech, relative to the ingested file. */
  readonly runs: readonly SpeechRun[];
  /** Source intervals protected by a customer revision. */
  readonly keep?: readonly SpeechRun[];
  readonly spoken: string;
  /**
   * `spoken`, word by word, with whisper's times. Absent where the words were
   * typed rather than transcribed, or transcribed before times were kept;
   * editors fall back to spreading the words across the measured speech.
   */
  readonly words?: readonly TimedWord[];
  /** Present on the answer that also supplies the cold open. */
  readonly coldOpen?: string;
  readonly emphasis?: { readonly phrase: string; readonly tone: "funny" | "meaningful" | "surprising" };
  /**
   * The lines a model chose to put on screen, quoted from `spoken` (Block 5b).
   * Absent when no model was asked or none answered; editors then choose by
   * rules. A quote that cannot be found in the words, or does not fit, is
   * passed over for the rules' choice — never trusted blindly.
   */
  readonly lines?: ChosenLines;
};

/** What a model picked from one answer, best first, every line quoted word for word. */
export type ChosenLines = {
  /** Short lines worth lifting out as a highlight. */
  readonly highlights: readonly string[];
  /** The one word that carries the answer, for a one-word highlight. */
  readonly word?: string;
  /** Lines worth captioning, about a third of what was said. */
  readonly keyLines: readonly string[];
};

export type StillAsset = { readonly assetId: string; readonly slotId: string };

export type ComposeInput = {
  readonly projectId: string;
  readonly template: Template;
  readonly answers: readonly IngestedAnswer[];
  readonly stills: readonly StillAsset[];
  readonly brollAssetIds: Readonly<Record<string, string>>;
  /** Optional quarter-second samples for silent inserts, indexed by asset. */
  readonly footageScores?: Readonly<Record<string, readonly number[]>>;
  /** assetId -> full duration, so a hold knows how much source is left. */
  readonly assetDurationMs: Readonly<Record<string, number>>;
  readonly track: {
    readonly id: string;
    readonly beatGridMs: readonly number[];
    /** Absent on inputs built before Phase 9, Block 4; without it and an
     *  ending cue the music is not fitted, and plays straight through. */
    readonly durationMs?: number;
    readonly cues: {
      readonly titleMs: number;
      readonly resolutionMs?: number;
      readonly endingMs?: number;
    };
  };
  readonly promptQuestionIds: readonly string[];
  /**
   * Each picture's size, from ingest. Decides how far a take can be punched
   * in before it looks soft (`framingLadder`). Absent: assumed 1080p, which
   * every browser take so far has been.
   */
  readonly assetSize?: Readonly<Record<string, { readonly width: number; readonly height: number }>>;
  /** The film's frame. Absent: 1440x1080. */
  readonly frame?: { readonly width: number; readonly height: number };
  /**
   * Whether somebody asked the questions on camera (`asking`: their ask is
   * at the start of each take and is heard in the film) or the person filmed
   * alone (`alone`: the question is shown on screen). Capture asks this up
   * front. Absent: `alone`, which is what every film so far has been.
   */
  readonly interviewer?: "asking" | "alone";
};

/** The cut, and notes on it for the log: what was skipped, and why. */
export type ComposeResult = {
  readonly edl: EDL;
  readonly notes: string[];
};

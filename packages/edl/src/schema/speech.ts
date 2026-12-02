import { z } from "zod";
import { Id, MsInt, MsPositive } from "./primitives.js";

/**
 * One spoken word.
 *
 * Timestamps are relative to the parent SpeechSegment and start at zero —
 * never source-file time, never absolute timeline time. The EDL carries the
 * exact timings the renderer needs, so the renderer never fetches or
 * interprets a transcript.
 */
export const WordCaptionSchema = z
  .object({
    text: z.string().min(1).max(64),
    startMs: MsInt,
    endMs: MsPositive,
  })
  .strict()
  .refine((w) => w.startMs < w.endMs, {
    message: "caption startMs must be < endMs",
    path: ["endMs"],
  });

/**
 * What the selection model is permitted to choose: a word range and a tone.
 * It cannot choose fonts, colours, placement or animation — those resolve from
 * template styling at render time.
 */
export const EmphasisSelectionSchema = z
  .object({
    startWord: z.number().int().nonnegative(),
    endWord: z.number().int().nonnegative(),
    tone: z.enum(["funny", "meaningful", "surprising"]),
  })
  .strict()
  .refine((e) => e.startWord <= e.endWord, {
    message: "emphasis startWord must be <= endWord",
    path: ["endWord"],
  });

/**
 * A highlight: one line of the answer shown as text in one of the reference
 * film's four treatments, while the voice carries on underneath.
 *
 *   build           the picture cuts to black and the words appear one by one
 *                   as they are said, then a hard cut back
 *   word            one word alone on black
 *   sideBar         a white bar down the frame's edge, the words stacked in it
 *   sideBarLetters  the same bar, one word at a time, its letters stacked,
 *                   each word as it is said
 *   capsBand        a full-width white band low in the frame, the words in
 *                   capitals, their spacing widening slowly
 *
 * Words are a range into the segment's `captions`; `startMs` is relative to
 * the segment like everything else in it. The two on-black treatments draw
 * their own black, so a highlight needs nothing from the visual timeline; the
 * bar and the band belong on the tightest framing, which is the editor's job.
 */
export const HighlightSchema = z
  .object({
    treatment: z.enum(["build", "word", "sideBar", "sideBarLetters", "capsBand"]),
    startWord: z.number().int().nonnegative(),
    endWord: z.number().int().nonnegative(),
    startMs: MsInt,
    durationMs: MsPositive,
  })
  .strict();

export const SpeechSegmentSchema = z
  .object({
    id: Id,
    questionId: Id,
    assetId: Id,
    startMs: MsInt,
    durationMs: MsPositive,
    sourceInMs: MsInt,
    sourceOutMs: MsPositive,
    captions: z.array(WordCaptionSchema).min(1),
    emphasis: EmphasisSelectionSchema.optional(),
    /**
     * The lines worth captioning, as word ranges into `captions`, for a
     * template whose caption policy is `key-lines`. Absent there: nothing in
     * this segment is captioned.
     */
    keyLines: z
      .array(
        z
          .object({ startWord: z.number().int().nonnegative(), endWord: z.number().int().nonnegative() })
          .strict(),
      )
      .optional(),
    highlights: z.array(HighlightSchema).optional(),
  })
  .strict();

export type Highlight = z.infer<typeof HighlightSchema>;
export type HighlightTreatment = Highlight["treatment"];
export type WordCaption = z.infer<typeof WordCaptionSchema>;
export type EmphasisSelection = z.infer<typeof EmphasisSelectionSchema>;
export type SpeechSegment = z.infer<typeof SpeechSegmentSchema>;

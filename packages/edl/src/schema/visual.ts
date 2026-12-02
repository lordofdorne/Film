import { z } from "zod";
import { Id, MsInt, MsPositive, TextKey, Unit } from "./primitives.js";
import { TransitionSchema } from "./transition.js";

/**
 * Fields common to every visual segment.
 *
 * `overlayTextKey` renders a template text key over the segment using the
 * reduced `overlay` treatment. It exists because the opening line of this form
 * sits over a candid moving image, and no other kind can carry text on picture.
 * It is a KEY, never a literal — the template owns all copy. A segment may not
 * carry both `overlayTextKey` and its own `textKey`; the validator rejects that
 * (OVERLAY_TEXT_COLLISION) since a discriminated union member cannot refine
 * itself and stay a ZodObject.
 */
const baseVisual = {
  id: Id,
  startMs: MsInt,
  durationMs: MsPositive,
  transitionIn: TransitionSchema,
  overlayTextKey: TextKey.optional(),
  /**
   * The segment fades to black over its last `fadeOutMs`. A `fade`
   * transition cannot do this: it stops drawing the outgoing segment and
   * fades the next one up from black. The reference's callback graphic and
   * dedication fade out on their own, into black.
   */
  fadeOutMs: MsInt.optional(),
};

export const TitleSegmentSchema = z
  .object({
    ...baseVisual,
    kind: z.literal("title"),
    textKey: TextKey,
    /**
     * finalWord: the reference film's title. Every word but the last fades in
     * together after a beat of black, then the last word; at the end the last
     * word lingers.
     */
    reveal: z.enum(["sequential", "fade", "finalWord"]),
    /**
     * How long the text stays on screen after this card ends, over whatever
     * comes next. The reference's title appears on black and stays while the
     * picture fades up beneath it.
     */
    carryMs: MsInt.optional(),
  })
  .strict();

export const BlackSegmentSchema = z
  .object({
    ...baseVisual,
    kind: z.literal("black"),
    textKey: TextKey.optional(),
    /**
     * Which type treatment the text gets. Defaults to the title's.
     *
     * A question card is a card on black like the end title, but the end title
     * is three words at 8.5vh and a question is a whole sentence — "What would
     * you like to say to whoever watches this?" set at title size is a wall.
     * `question` is the treatment the template already tuned for question
     * wording, which is the same reason the format's `titleMaxChars` does not
     * apply to it. `line` is the overlay type, centred and set normally: the
     * reference's opening line.
     */
    textStyle: z.enum(["title", "question", "line"]).optional(),
    /**
     * How the text appears: all at once (`cut`, the reference's question
     * cards and opening line), fading together (`fade`, the default), or
     * the title's `finalWord`.
     */
    reveal: z.enum(["cut", "fade", "finalWord"]).optional(),
    /** As on a title: the text stays this long over what follows. */
    carryMs: MsInt.optional(),
  })
  .strict();

/**
 * A talking head.
 *
 * There is deliberately no audio, volume, gain or muted field. Every frame of
 * interview audio comes from the speech track; because the object is strict,
 * an EDL that tries to unmute a picture segment is not a bug that renders
 * wrong, it is a parse error. See docs/proposal §7.
 *
 * JSON `1.0` parses to the number 1, so z.literal(1) is the correct spelling
 * of the 1.0 punch-in scale.
 */
export const InterviewSegmentSchema = z
  .object({
    ...baseVisual,
    kind: z.literal("interview"),
    assetId: Id,
    sourceInMs: MsInt,
    sourceOutMs: MsPositive,
    /**
     * How tight the framing is: 1 covers the frame, above 1 punches in. Which
     * values are allowed is the template's (`interviewScales`); how far a take
     * can be enlarged before it looks soft depends on its resolution, which
     * the validator warns about (INTERVIEW_UPSCALED).
     */
    scale: z.number().min(1).max(2),
    /**
     * Where the punched-in crop sits sideways, from -1 (as far left as the
     * picture allows) to 1 (as far right). Absent: centred. One phone has one
     * angle; moving the crop as well as tightening it is what makes a framing
     * change read as a cut, and a highlight's side bar needs room beside the
     * subject.
     */
    offsetX: z.number().min(-1).max(1).optional(),
  })
  .strict();

export const PhotoSegmentSchema = z
  .object({
    ...baseVisual,
    kind: z.literal("photo"),
    assetId: Id,
    slotId: Id,
    focalPoint: z.object({ x: Unit, y: Unit }).strict(),
    motion: z.enum(["in", "out", "panLeft", "panRight", "still"]),
    intensity: Unit,
    /**
     * The photo's own reveal animation. Ignored when transitionIn.type is not
     * "cut" — you cannot inset-expand out of a dissolve (proposal §8.8).
     */
    entry: z.enum(["cut", "insetExpand"]),
    /**
     * A pale glow around the picture instead of the dark vignette, like an old
     * portrait print: the reference film shows its early photograph this way.
     */
    glow: z.boolean().optional(),
    /**
     * Shown whole on black at this fraction of the frame's height, still,
     * instead of filling the frame: the reference's callback graphic, the
     * keepsake set small on black near the end.
     */
    onBlack: z.number().min(0.05).max(1).optional(),
  })
  .strict();

/**
 * Supplementary video. Source audio is not muted by default — it is absent,
 * unless the edit asks for it with `sound`.
 */
export const BrollSegmentSchema = z
  .object({
    ...baseVisual,
    kind: z.literal("broll"),
    assetId: Id,
    slotId: Id,
    sourceInMs: MsInt,
    sourceOutMs: MsPositive,
    /**
     * Play the clip's own sound, at `gainDb` on top of its ingest level: the
     * reference's candid open and the keepsake being handed over are heard,
     * not just seen. Never over anybody speaking (CLIP_SOUND_OVER_SPEECH);
     * the music ducks under it as it does under a voice.
     */
    sound: z.object({ gainDb: z.number().min(-30).max(6) }).strict().optional(),
  })
  .strict();

export const VisualSegmentSchema = z.discriminatedUnion("kind", [
  TitleSegmentSchema,
  BlackSegmentSchema,
  InterviewSegmentSchema,
  PhotoSegmentSchema,
  BrollSegmentSchema,
]);

export type TitleSegment = z.infer<typeof TitleSegmentSchema>;
export type BlackSegment = z.infer<typeof BlackSegmentSchema>;
export type InterviewSegment = z.infer<typeof InterviewSegmentSchema>;
export type PhotoSegment = z.infer<typeof PhotoSegmentSchema>;
export type BrollSegment = z.infer<typeof BrollSegmentSchema>;
export type VisualSegment = z.infer<typeof VisualSegmentSchema>;

export type VisualKind = VisualSegment["kind"];

/** Segments that trim a time range out of a source media file. */
export type TimedVisualSegment = InterviewSegment | BrollSegment;

export const isTimedVisual = (s: VisualSegment): s is TimedVisualSegment =>
  s.kind === "interview" || s.kind === "broll";

/** Segments that occupy a named template slot. */
export const hasSlot = (s: VisualSegment): s is PhotoSegment | BrollSegment =>
  s.kind === "photo" || s.kind === "broll";

export const endOf = (s: { startMs: number; durationMs: number }): number =>
  s.startMs + s.durationMs;

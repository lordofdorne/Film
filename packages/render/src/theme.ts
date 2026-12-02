import type { Format } from "@film/formats";
import { safeArea } from "@film/formats";
import type { TemplateStyling } from "@film/templates";

/**
 * Every dimension used by a component is derived here from the active format
 * and the template's styling. No component reads an unscaled constant, so
 * registering a second format changes the numbers everywhere at once.
 */
export type Theme = {
  readonly fontFamily: string;
  /** How lines are spread across the frame; null sets every line normally. */
  readonly spread: {
    readonly base: number;
    readonly perWord: number;
    readonly max: number;
    readonly maxWords: number;
  } | null;
  readonly safe: { x: number; y: number; width: number; height: number };
  readonly caption: {
    fontSize: number;
    fontWeight: number;
    letterSpacing: number;
    color: string;
    textShadow: string;
    lineHeight: number;
    maxLines: number;
    bottom: number;
    maxWidth: number;
  };
  readonly question: {
    fontSize: number;
    fontWeight: number;
    letterSpacing: number;
    color: string;
    textShadow: string;
    lineHeight: number;
    maxWidth: number;
    revealFadeMs: number;
    dip: { depth: number; holdMs: number; fadeMs: number } | null;
  };
  readonly title: {
    fontSize: number;
    fontWeight: number;
    letterSpacing: number;
    color: string;
    background: string;
    lineHeight: number;
    maxWidth: number;
    revealPerWordMs: number;
    revealFadeMs: number;
    finalWord: { revealDelayMs: number; finalWordFadeMs: number; exitMs: number };
  };
  readonly overlay: {
    fontSize: number;
    fontWeight: number;
    letterSpacing: number;
    color: string;
    textShadow: string;
    maxWidth: number;
    lineHeight: number;
  };
  readonly emphasis: {
    fontSize: number;
    fontWeight: number;
    letterSpacing: number;
    textShadow: string;
    toneFill: Readonly<Record<"funny" | "meaningful" | "surprising", string>>;
    lineHeight: number;
    maxWidth: number;
    riseMs: number;
    holdScale: number;
  };
  readonly highlight: {
    fontSize: number;
    fontWeight: number;
    letterSpacing: number;
    color: string;
    ink: string;
    paper: string;
    /** In pixels, at the frame's left or right edge. */
    bar: { width: number; side: "left" | "right" };
    /** In pixels from the top; tracking in ems. */
    band: { top: number; height: number; trackingFrom: number; trackingTo: number };
  };
};

/** Highlights for a template that does not style its own. */
const DEFAULT_HIGHLIGHT: NonNullable<TemplateStyling["highlight"]> = {
  weight: 400,
  sizeVh: 0.03,
  tracking: 0,
  fill: "#FFFFFF",
  ink: "#111111",
  paper: "#FFFFFF",
  bar: { widthFraction: 0.12, side: "right" },
  band: { top: 0.72, bottom: 0.82, trackingFrom: 0.05, trackingTo: 0.25 },
};

export const buildTheme = (styling: TemplateStyling, format: Format): Theme => {
  const safe = safeArea(format);
  const scale = format.height * format.captionScale;
  const em = (sizeVh: number): number => Math.round(sizeVh * scale);

  const captionSize = em(styling.caption.sizeVh);
  const questionSize = em(styling.question.sizeVh);
  const titleSize = em(styling.title.sizeVh);
  const overlaySize = em(styling.overlay.sizeVh);
  const emphasisSize = em(styling.emphasis.sizeVh);
  const highlight = styling.highlight ?? DEFAULT_HIGHLIGHT;
  const highlightSize = em(highlight.sizeVh);

  return {
    fontFamily: styling.fontFamily,
    spread: styling.spread ?? null,
    safe,
    caption: {
      fontSize: captionSize,
      fontWeight: styling.caption.weight,
      letterSpacing: styling.caption.tracking * captionSize,
      color: styling.caption.fill,
      textShadow: styling.caption.shadow,
      lineHeight: 1.28,
      maxLines: styling.caption.maxLines,
      bottom: Math.round(styling.caption.bottomInsetVh * format.height),
      maxWidth: safe.width,
    },
    question: {
      fontSize: questionSize,
      fontWeight: styling.question.weight,
      letterSpacing: styling.question.tracking * questionSize,
      color: styling.question.fill,
      textShadow: styling.question.shadow,
      lineHeight: 1.2,
      maxWidth: safe.width,
      revealFadeMs: styling.question.revealFadeMs,
      dip: styling.question.dip ?? null,
    },
    title: {
      fontSize: titleSize,
      fontWeight: styling.title.weight,
      letterSpacing: styling.title.tracking * titleSize,
      color: styling.title.fill,
      background: styling.title.background,
      lineHeight: 1.18,
      maxWidth: safe.width,
      revealPerWordMs: styling.title.revealPerWordMs,
      revealFadeMs: styling.title.revealFadeMs,
      // A template without the finalWord timings still renders one sensibly.
      finalWord: styling.title.finalWord ?? {
        revealDelayMs: 0,
        finalWordFadeMs: styling.title.revealFadeMs,
        exitMs: 1_200,
      },
    },
    overlay: {
      fontSize: overlaySize,
      fontWeight: styling.overlay.weight,
      letterSpacing: styling.overlay.tracking * overlaySize,
      color: styling.overlay.fill,
      textShadow: styling.overlay.shadow,
      maxWidth: safe.width,
      lineHeight: 1.3,
    },
    emphasis: {
      fontSize: emphasisSize,
      fontWeight: styling.emphasis.weight,
      letterSpacing: styling.emphasis.tracking * emphasisSize,
      textShadow: styling.emphasis.shadow,
      toneFill: styling.emphasis.toneFill,
      lineHeight: 1.22,
      maxWidth: safe.width,
      riseMs: styling.emphasis.riseMs,
      holdScale: styling.emphasis.holdScale,
    },
    highlight: {
      fontSize: highlightSize,
      fontWeight: highlight.weight,
      letterSpacing: highlight.tracking * highlightSize,
      color: highlight.fill,
      ink: highlight.ink,
      paper: highlight.paper,
      bar: { width: Math.round(highlight.bar.widthFraction * format.width), side: highlight.bar.side },
      band: {
        top: Math.round(highlight.band.top * format.height),
        height: Math.round((highlight.band.bottom - highlight.band.top) * format.height),
        trackingFrom: highlight.band.trackingFrom,
        trackingTo: highlight.band.trackingTo,
      },
    },
  };
};

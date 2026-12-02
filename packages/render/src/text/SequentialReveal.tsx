import { useCurrentFrame, useVideoConfig } from "remotion";

import type { Theme } from "../theme.js";
import { ramp, SpreadLine, type LineType } from "./SpreadLine.js";

export type RevealMode = "sequential" | "fade" | "cut" | "finalWord";

/** How long ordinary card text takes to leave when it has an exit. */
export const PLAIN_EXIT_MS = 600;

/**
 * Card text: a title, a question on black, or the opening line.
 *
 * Deterministic by construction: each word's opacity is a pure function of
 * the frame and the template's timings. Four reveals:
 *
 *   sequential  one word after another
 *   fade        all together, over the style's fade
 *   cut         all at once (the reference's question cards and opening line)
 *   finalWord   the reference's title: a beat of black, every word but the
 *               last together, then the last on its own
 *
 * With `exitAtMs`, the text also leaves: a finalWord title's other words go
 * first and its last word lingers; anything else fades out together.
 */
export const SequentialReveal = ({
  text,
  theme,
  mode,
  style = "title",
  frameWidth,
  exitAtMs,
}: {
  readonly text: string;
  readonly theme: Theme;
  readonly mode: RevealMode;
  /**
   * Which type treatment to set it in. `question` is sized for a sentence;
   * `line` is the overlay type set normally, for the opening line.
   */
  readonly style?: "title" | "question" | "line";
  readonly frameWidth: number;
  readonly exitAtMs?: number;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ms = (frame / fps) * 1000;

  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const { revealPerWordMs, finalWord } = theme.title;
  const type: LineType =
    style === "question"
      ? theme.question
      : style === "line"
        ? theme.overlay
        : theme.title;
  const fadeMs = style === "question" ? theme.question.revealFadeMs : theme.title.revealFadeMs;
  const last = words.length - 1;

  const entrance = (i: number): number => {
    switch (mode) {
      case "cut":
        return 1;
      case "fade":
        return ramp(ms, 0, fadeMs);
      case "sequential":
        return ramp(ms, i * revealPerWordMs, fadeMs);
      case "finalWord":
        return i < last || last === 0
          ? ramp(ms, finalWord.revealDelayMs, theme.title.revealFadeMs)
          : ramp(ms, finalWord.revealDelayMs + theme.title.revealFadeMs, finalWord.finalWordFadeMs);
    }
  };

  const exit = (i: number): number => {
    if (exitAtMs === undefined) return 1;
    if (mode === "finalWord" && last > 0) {
      const othersMs = finalWord.exitMs * 0.45;
      return i < last
        ? 1 - ramp(ms, exitAtMs, othersMs)
        : 1 - ramp(ms, exitAtMs + othersMs, finalWord.exitMs - othersMs);
    }
    return 1 - ramp(ms, exitAtMs, PLAIN_EXIT_MS);
  };

  return (
    <SpreadLine
      words={words.map((w, i) => ({ text: w, opacity: entrance(i) * exit(i) }))}
      type={type}
      theme={theme}
      frameWidth={frameWidth}
      spread={style !== "line"}
    />
  );
};

/** When text with this reveal should begin leaving, for text that ends at `endMs`. */
export const exitStartMs = (theme: Theme, mode: RevealMode, endMs: number): number =>
  endMs - (mode === "finalWord" ? theme.title.finalWord.exitMs : PLAIN_EXIT_MS);

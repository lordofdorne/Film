import type { CSSProperties } from "react";

import type { Theme } from "../theme.js";

/**
 * 0 before `startMs`, 1 after `startMs + durationMs`, linear between. A zero
 * duration is a cut: the reference film's question cards and opening line
 * appear at once, and Remotion's interpolate refuses an empty range.
 */
export const ramp = (ms: number, startMs: number, durationMs: number): number => {
  if (durationMs <= 0) return ms >= startMs ? 1 : 0;
  return Math.min(1, Math.max(0, (ms - startMs) / durationMs));
};

/**
 * How wide a spread line is, as a fraction of the frame, or null when the
 * line is set normally (no spread configured, or too many words to spread).
 */
export const spreadMeasure = (spread: Theme["spread"], words: number): number | null => {
  if (spread === null || words < 2 || words > spread.maxWords) return null;
  return Math.min(spread.max, spread.base + spread.perWord * words);
};

export type LineType = {
  readonly fontSize: number;
  readonly fontWeight: number;
  readonly letterSpacing: number;
  readonly color: string;
  readonly textShadow?: string;
  readonly lineHeight: number;
  readonly maxWidth: number;
};

/**
 * One line of words, each with its own opacity, spread across a measure in
 * the reference film's way or set normally.
 *
 * Spread: a single line, its words pushed to the ends of a measure that
 * grows with the word count, so a short title's words sit far apart. Set: a
 * centred block that wraps, for anything too long to spread.
 */
export const SpreadLine = ({
  words,
  type,
  theme,
  frameWidth,
  spread = true,
  style,
}: {
  readonly words: ReadonlyArray<{ readonly text: string; readonly opacity: number }>;
  readonly type: LineType;
  readonly theme: Theme;
  readonly frameWidth: number;
  /** False sets the line normally whatever the template says. */
  readonly spread?: boolean;
  readonly style?: CSSProperties;
}) => {
  const measure = spread ? spreadMeasure(theme.spread, words.length) : null;
  const shared: CSSProperties = {
    fontFamily: theme.fontFamily,
    fontSize: type.fontSize,
    fontWeight: type.fontWeight,
    letterSpacing: type.letterSpacing,
    lineHeight: type.lineHeight,
    color: type.color,
    ...(type.textShadow === undefined ? {} : { textShadow: type.textShadow }),
    ...style,
  };

  if (measure !== null) {
    return (
      <div
        style={{
          ...shared,
          display: "flex",
          flexWrap: "nowrap",
          justifyContent: "space-between",
          width: Math.round(frameWidth * measure),
          whiteSpace: "nowrap",
        }}
      >
        {words.map((w, i) => (
          <span key={`${w.text}-${String(i)}`} style={{ opacity: w.opacity }}>
            {w.text}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div
      style={{
        ...shared,
        maxWidth: type.maxWidth,
        textAlign: "center",
        textWrap: "balance",
      }}
    >
      {words.map((w, i) => (
        <span key={`${w.text}-${String(i)}`} style={{ opacity: w.opacity }}>
          {i === 0 ? "" : " "}
          {w.text}
        </span>
      ))}
    </div>
  );
};

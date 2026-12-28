import type { Highlight, WordCaption } from "@film/edl";
import type { CSSProperties } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";

import type { Theme } from "../theme.js";

/**
 * Roughly how wide a character of the film's thin face is, in ems. Only used
 * to shrink text that would not fit its bar or band; a guess that errs wide
 * shrinks a little early, which is the safe way round.
 */
const CHAR_EM = 0.56;

/** Space left either side of the words inside the bar, as a fraction of it. */
const BAR_INSET = 0.08;

/**
 * One highlight: a line of the answer shown as text while the voice carries
 * on, in one of the reference film's four treatments (`HighlightSchema`).
 *
 * Drawn on its own layer above the pictures, the on-black treatments paint
 * their own black, so the visual timeline underneath does not need to know a
 * highlight is there. Each word's timing comes from the speech segment's
 * captions, shifted so 0 is the highlight's first frame: a word "appears as
 * it is said" because it appears at the frame its caption starts.
 *
 * Text is hard on throughout, as in the reference: highlights cut in, cut
 * out, and build word by word without fades.
 */
export const HighlightView = ({
  highlight,
  captions,
  theme,
  frameWidth,
}: {
  readonly highlight: Highlight;
  /** The speech segment's captions; times are relative to that segment. */
  readonly captions: readonly WordCaption[];
  readonly theme: Theme;
  readonly frameWidth: number;
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const ms = (frame / fps) * 1000;

  const words = captions
    .slice(highlight.startWord, highlight.endWord + 1)
    .map((w, i, all) => ({
      // Lifted out of its sentence, a line should not trail off on a comma.
      text: i === all.length - 1 ? w.text.replace(/[,;:—–-]+$/, "") : w.text,
      atMs: w.startMs - highlight.startMs,
    }));
  const t = theme.highlight;
  const type: CSSProperties = {
    fontFamily: theme.fontFamily,
    fontWeight: t.fontWeight,
    lineHeight: 1.15,
    whiteSpace: "nowrap",
  };

  switch (highlight.treatment) {
    case "build":
    case "word": {
      const shown = highlight.treatment === "build" ? words.filter((w) => ms >= w.atMs) : words;
      return (
        <AbsoluteFill
          style={{ backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}
        >
          <div
            style={{
              ...type,
              fontSize: t.fontSize,
              letterSpacing: t.letterSpacing,
              color: t.color,
              maxWidth: theme.safe.width,
              whiteSpace: "normal",
              textAlign: "center",
            }}
          >
            {/* Every word is laid out from the first frame and the unsaid ones
                are transparent, so the line never reflows as it builds. */}
            {words.map((w, i) => (
              <span key={i} style={{ opacity: shown.includes(w) ? 1 : 0 }}>
                {i > 0 ? " " : ""}
                {w.text}
              </span>
            ))}
          </div>
        </AbsoluteFill>
      );
    }

    case "sideBar":
    case "sideBarLetters": {
      const inner = t.bar.width * (1 - 2 * BAR_INSET);
      let lines: string[];
      if (highlight.treatment === "sideBar") {
        lines = words.map((w) => w.text);
      } else {
        // The word being said, its letters one above the other. Before the
        // first word is said the bar is up and empty.
        const current = [...words].reverse().find((w) => ms >= w.atMs);
        lines = current === undefined ? [] : [...current.text.toUpperCase()];
      }
      const widest = Math.max(1, ...lines.map((l) => l.length));
      const fontSize = Math.min(t.fontSize, inner / (widest * CHAR_EM));
      return (
        <AbsoluteFill style={{ pointerEvents: "none" }}>
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              [t.bar.side]: 0,
              width: t.bar.width,
              backgroundColor: t.paper,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {lines.map((line, i) => (
              <div
                key={i}
                style={{
                  ...type,
                  fontSize,
                  letterSpacing: t.letterSpacing,
                  lineHeight: highlight.treatment === "sideBarLetters" ? 1.05 : 1.3,
                  color: t.ink,
                }}
              >
                {line}
              </div>
            ))}
          </div>
        </AbsoluteFill>
      );
    }

    case "capsBand": {
      const text = words.map((w) => w.text).join(" ").toUpperCase();
      const progress = durationInFrames <= 1 ? 1 : frame / (durationInFrames - 1);
      const tracking = t.band.trackingFrom + (t.band.trackingTo - t.band.trackingFrom) * progress;
      // Sized so the line still fits at its widest spacing.
      const fontSize = Math.min(
        t.fontSize,
        (frameWidth * 0.9) / (text.length * (CHAR_EM + t.band.trackingTo)),
      );
      const spacing = tracking * fontSize;
      return (
        <AbsoluteFill style={{ pointerEvents: "none" }}>
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: t.band.top,
              height: t.band.height,
              backgroundColor: t.paper,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                ...type,
                fontSize,
                letterSpacing: spacing,
                // letter-spacing trails the last letter too; pad the front by
                // the same so the line stays centred as it widens.
                paddingLeft: spacing,
                color: t.ink,
              }}
            >
              {text}
            </div>
          </div>
        </AbsoluteFill>
      );
    }
  }
};

/** True while any of the segment's highlights is up, at segment time `ms`. */
export const insideHighlight = (
  highlights: readonly Highlight[] | undefined,
  ms: number,
): boolean =>
  (highlights ?? []).some((h) => ms >= h.startMs && ms < h.startMs + h.durationMs);

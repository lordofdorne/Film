import type { QuestionPromptSegment } from "@film/edl";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";

import type { Theme } from "../theme.js";
import { ramp, SpreadLine } from "./SpreadLine.js";

/**
 * A question over the storyteller's picture, each word appearing at its own
 * time (all at once when the editor gives them one time).
 *
 * As a dip (`dim`), the picture drops nearly to black the moment the question
 * appears, holds, then comes back up while the question stays: the reference
 * film's fourth question. The darkening is drawn here, over the pictures and
 * under the words, so it needs nothing from the visual timeline.
 */
export const QuestionPrompt = ({
  segment,
  theme,
  frameWidth,
}: {
  readonly segment: QuestionPromptSegment;
  readonly theme: Theme;
  readonly frameWidth: number;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ms = (frame / fps) * 1000;

  const dip = segment.dim === true ? theme.question.dip : null;
  const darkness = dip === null ? 0 : dip.depth * (1 - ramp(ms, dip.holdMs, dip.fadeMs));

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {darkness > 0 && <AbsoluteFill style={{ backgroundColor: "#000", opacity: darkness }} />}
      {segment.hideText !== true && (
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          padding: `${String(theme.safe.y)}px ${String(theme.safe.x)}px`,
        }}
      >
        <SpreadLine
          words={segment.captions.map((word) => ({
            text: word.text,
            opacity: ramp(ms, word.startMs, theme.question.revealFadeMs),
          }))}
          type={theme.question}
          theme={theme}
          frameWidth={frameWidth}
        />
      </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

import { AbsoluteFill, Sequence } from "remotion";
import { MediaSequence } from "./timing/MediaSequence.js";
import { ClipSoundTrack } from "./audio/ClipSoundTrack.js";
import { MusicBed } from "./audio/MusicBed.js";
import { GradeFilters } from "./grade/grade.js";
import { PromptTrack } from "./audio/PromptTrack.js";
import { SpeechTrack } from "./audio/SpeechTrack.js";
import { assertFontReady, registerFont } from "./fonts.js";
import type { FilmProps } from "./props.js";
import { CardText, VisualSegmentView } from "./segments/VisualSegmentView.js";
import { Captions } from "./text/Captions.js";
import { HighlightView } from "./text/Highlight.js";
import { QuestionPrompt } from "./text/QuestionPrompt.js";
import { buildTheme } from "./theme.js";
import { msToFrame, promptWindows, speechWindows, visualWindows } from "./timing/windows.js";

// Register the face during module evaluation, before React mounts.
registerFont();

/**
 * The whole film: a pure function of (EDL, format, frame).
 *
 * No Math.random, no Date.now, no reads of anything outside props. Every
 * choice that could have varied was resolved upstream and stored in the EDL,
 * which is what makes two renders of the same document comparable frame by
 * frame.
 *
 * Layer order, bottom to top:
 *   black backdrop   — what a `fade` transition reveals
 *   visual segments  — in array order, so an incoming segment paints over its
 *                      predecessor and its opacity ramp IS the crossfade
 *   carried text     — a card's text that stays up over the pictures after it
 *   answer captions  — above all picture, driven only by the speech track
 *   highlights       — a line of the answer as text, on black or on a bar or
 *                      band over the picture; captions step aside for them
 *   question prompts — timed question text, optionally paired with audio
 *   audio            — answers, interviewer prompts, clips that keep their
 *                      own sound, then ducked music
 */
export const FilmComposition = (props: FilmProps) => {
  const { edl, format, styling } = props;
  assertFontReady();
  const theme = buildTheme(styling, format);
  const showCaptions = styling.captionPolicy !== "emphasis-only";
  const keyLinesOnly = styling.captionPolicy === "key-lines";

  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <GradeFilters props={props} />
      {visualWindows(edl).map((window) => (
        <MediaSequence
          key={window.segment.id}
          from={window.fromFrame}
          durationInFrames={window.durationInFrames}
          name={`${window.segment.kind}:${window.segment.id}`}
        >
          <VisualSegmentView window={window} props={props} theme={theme} />
        </MediaSequence>
      ))}

      {/* Card text that stays up over the pictures after its card ends: the
          reference's opening line and title, on black and then over the
          picture fading up beneath them. */}
      {edl.visualSegments.flatMap((segment) =>
        (segment.kind === "title" || segment.kind === "black") &&
        segment.textKey !== undefined &&
        (segment.carryMs ?? 0) > 0
          ? [
              <Sequence
                key={`carried-${segment.id}`}
                from={msToFrame(segment.startMs, edl.fps)}
                durationInFrames={Math.max(
                  1,
                  msToFrame(segment.startMs + segment.durationMs + (segment.carryMs ?? 0), edl.fps) -
                    msToFrame(segment.startMs, edl.fps),
                )}
                name={`carried:${segment.id}`}
              >
                <AbsoluteFill
                  style={{
                    alignItems: "center",
                    justifyContent: "center",
                    padding: `${String(theme.safe.y)}px ${String(theme.safe.x)}px`,
                    pointerEvents: "none",
                  }}
                >
                  <CardText segment={segment} textKey={segment.textKey} props={props} theme={theme} />
                </AbsoluteFill>
              </Sequence>,
            ]
          : [],
      )}

      {showCaptions &&
        speechWindows(edl).map(({ segment, fromFrame, durationInFrames }) => (
          <Sequence
            key={`caption-${segment.id}`}
            from={fromFrame}
            durationInFrames={durationInFrames}
            layout="none"
            name={`captions:${segment.id}`}
          >
            <Captions segment={segment} theme={theme} keyLinesOnly={keyLinesOnly} frameWidth={format.width} />
          </Sequence>
        ))}

      {edl.speechSegments.flatMap((segment) =>
        (segment.highlights ?? []).map((highlight, k) => {
          const from = msToFrame(segment.startMs + highlight.startMs, edl.fps);
          const to = msToFrame(segment.startMs + highlight.startMs + highlight.durationMs, edl.fps);
          return (
            <Sequence
              key={`highlight-${segment.id}-${String(k)}`}
              from={from}
              durationInFrames={Math.max(1, to - from)}
              name={`highlight:${segment.id}:${highlight.treatment}`}
            >
              <HighlightView
                highlight={highlight}
                captions={segment.captions}
                theme={theme}
                frameWidth={format.width}
              />
            </Sequence>
          );
        }),
      )}

      {promptWindows(edl).map(({ segment, fromFrame, durationInFrames }) => (
        <Sequence
          key={`question-${segment.id}`}
          from={fromFrame}
          durationInFrames={durationInFrames}
          layout="none"
          name={`question:${segment.id}`}
        >
          <QuestionPrompt segment={segment} theme={theme} frameWidth={format.width} />
        </Sequence>
      ))}

      <SpeechTrack props={props} />
      <PromptTrack props={props} />
      <ClipSoundTrack props={props} />
      <MusicBed props={props} />
    </AbsoluteFill>
  );
};

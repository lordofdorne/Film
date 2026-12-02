import type { BlackSegment, TitleSegment, VisualSegment } from "@film/edl";
import { AbsoluteFill, Img, interpolate, useCurrentFrame } from "remotion";
import { resolveSrc } from "../assets/resolveSrc.js";
import { coverSize, framePhoto, frameStyle, frameVideo } from "../framing/photoFraming.js";
import { Glow, gradeStyle, Vignette } from "../grade/grade.js";
import { assetPath, assetSize, resolvedText, type FilmProps } from "../props.js";
import { OverlayText } from "../text/OverlayText.js";
import { exitStartMs, SequentialReveal, type RevealMode } from "../text/SequentialReveal.js";
import type { Theme } from "../theme.js";
import type { VisualWindow } from "../timing/windows.js";
import { PictureOnlyVideo } from "../video/PictureOnlyVideo.js";
import { msToFrame } from "../timing/windows.js";

/**
 * One visual segment, drawn inside its own <Sequence>. `frame` here is
 * relative to the segment's start, which is what makes every animation below a
 * pure function of position within the segment rather than of absolute time.
 */
/** How a title or black card's text appears; a black card fades unless told otherwise. */
export const cardReveal = (segment: TitleSegment | BlackSegment): RevealMode =>
  segment.kind === "title" ? segment.reveal : (segment.reveal ?? "fade");

/**
 * A card's text, from its first frame. Titles that reveal with `finalWord`
 * also leave that way at the end, last word lingering; carried text leaves
 * where its carry ends.
 */
export const CardText = ({
  segment,
  textKey,
  props,
  theme,
}: {
  readonly segment: TitleSegment | BlackSegment;
  readonly textKey: string;
  readonly props: FilmProps;
  readonly theme: Theme;
}) => {
  const mode = cardReveal(segment);
  const endMs = segment.durationMs + (segment.carryMs ?? 0);
  const leaves = mode === "finalWord" || (segment.carryMs ?? 0) > 0;
  return (
    <SequentialReveal
      text={resolvedText(props, textKey)}
      theme={theme}
      mode={mode}
      style={segment.kind === "black" ? (segment.textStyle ?? "title") : "title"}
      frameWidth={props.format.width}
      {...(leaves ? { exitAtMs: exitStartMs(theme, mode, endMs) } : {})}
    />
  );
};

/** How long the flashing print stays on, then off: about four frames each. */
const FLICKER_BEAT_FRAMES = 4;

export const VisualSegmentView = ({
  window,
  props,
  theme,
}: {
  readonly window: VisualWindow;
  readonly props: FilmProps;
  readonly theme: Theme;
}) => {
  const frame = useCurrentFrame();
  const { segment, transitionFrames, transitionType, durationInFrames } = window;

  /**
   * Both crossfade and fade ramp the incoming segment's opacity. They differ
   * in what sits underneath: for a crossfade the previous segment is still
   * being drawn, for a fade it has already stopped (its window was truncated),
   * so the ramp happens over black. One opacity ramp, two readings.
   */
  // A flicker draws its own entrance (the print, then the blur), so the
  // segment is fully opaque from its first frame; transparent parts of it
  // let the outgoing shot show through.
  const opacity =
    transitionType === "cut" || transitionType === "flicker" || transitionFrames === 0
      ? 1
      : interpolate(frame, [0, transitionFrames], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });

  const progress = durationInFrames <= 1 ? 0 : frame / (durationInFrames - 1);

  // Fading out to black on its own: the black backdrop shows through.
  const fadeOutFrames = msToFrame(segment.fadeOutMs ?? 0, props.format.fps);
  const fadeOut =
    fadeOutFrames <= 0
      ? 1
      : interpolate(frame, [durationInFrames - fadeOutFrames, durationInFrames], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });

  return (
    <AbsoluteFill style={{ opacity: opacity * fadeOut }}>
      <SegmentBody
        segment={segment}
        props={props}
        theme={theme}
        progress={progress}
        frame={frame}
        transitionType={transitionType}
        transitionFrames={transitionFrames}
      />
      {segment.overlayTextKey !== undefined && (
        <OverlayText text={resolvedText(props, segment.overlayTextKey)} theme={theme} />
      )}
    </AbsoluteFill>
  );
};

const SegmentBody = ({
  segment,
  props,
  theme,
  progress,
  frame,
  transitionType,
  transitionFrames,
}: {
  readonly segment: VisualSegment;
  readonly props: FilmProps;
  readonly theme: Theme;
  readonly progress: number;
  readonly frame: number;
  readonly transitionType: VisualWindow["transitionType"];
  readonly transitionFrames: number;
}) => {
  const { format } = props;

  switch (segment.kind) {
    case "black":
    case "title": {
      const carried = (segment.carryMs ?? 0) > 0;
      const textKey = segment.textKey;
      return (
        <AbsoluteFill
          style={{
            backgroundColor: theme.title.background,
            alignItems: "center",
            justifyContent: "center",
            padding: `${String(theme.safe.y)}px ${String(theme.safe.x)}px`,
          }}
        >
          {/* Carried text is drawn by the film, above every picture, so it can
              stay up after this card ends: see CarriedText. */}
          {textKey !== undefined && !carried && (
            <CardText segment={segment} textKey={textKey} props={props} theme={theme} />
          )}
        </AbsoluteFill>
      );
    }

    case "interview": {
      const size = assetSize(props, segment.assetId);
      const box = frameVideo({
        sourceWidth: size.width,
        sourceHeight: size.height,
        outWidth: format.width,
        outHeight: format.height,
        scale: segment.scale,
        ...(segment.offsetX !== undefined ? { offsetX: segment.offsetX } : {}),
      });
      return (
        <AbsoluteFill style={{ backgroundColor: "#000", overflow: "hidden" }}>
          <PictureOnlyVideo
            src={resolveSrc(assetPath(props, segment.assetId))}
            trimBefore={msToFrame(segment.sourceInMs, format.fps)}
            trimAfter={msToFrame(segment.sourceOutMs, format.fps)}
            style={{ ...frameStyle(box), ...gradeStyle(props, segment.assetId) }}
          />
          <Vignette props={props} />
        </AbsoluteFill>
      );
    }

    case "broll": {
      const size = assetSize(props, segment.assetId);
      const box = frameVideo({
        sourceWidth: size.width,
        sourceHeight: size.height,
        outWidth: format.width,
        outHeight: format.height,
        scale: 1,
      });
      return (
        <AbsoluteFill style={{ backgroundColor: "#000", overflow: "hidden" }}>
          <PictureOnlyVideo
            src={resolveSrc(assetPath(props, segment.assetId))}
            trimBefore={msToFrame(segment.sourceInMs, format.fps)}
            trimAfter={msToFrame(segment.sourceOutMs, format.fps)}
            style={{ ...frameStyle(box), ...gradeStyle(props, segment.assetId) }}
          />
          <Vignette props={props} />
        </AbsoluteFill>
      );
    }

    case "photo": {
      const size = assetSize(props, segment.assetId);
      const geometry = {
        sourceWidth: size.width,
        sourceHeight: size.height,
        outWidth: format.width,
        outHeight: format.height,
      };
      const box = framePhoto({
        ...geometry,
        focalPoint: segment.focalPoint,
        motion: segment.motion,
        intensity: segment.intensity,
        progress,
      });
      const base = coverSize(geometry);
      const src = resolveSrc(assetPath(props, segment.assetId));

      // On black: the whole picture, small and still, centred.
      if (segment.onBlack !== undefined) {
        const height = format.height * segment.onBlack;
        const width = Math.min(format.width * 0.9, (height * size.width) / size.height);
        return (
          <AbsoluteFill style={{ backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}>
            <Img
              src={src}
              style={{ width, height: (width * size.height) / size.width, objectFit: "contain", ...gradeStyle(props, segment.assetId) }}
              pauseWhenLoading
            />
          </AbsoluteFill>
        );
      }

      /**
       * flicker: for its first three quarters the photograph is a small print
       * flashing over the shot it is replacing, which keeps playing
       * underneath; then it rises full-frame out of a blur. Measured from the
       * reference: on and off in beats of about four frames for about a
       * second, then a blur of a few frames.
       */
      const flickering = transitionType === "flicker" && frame < transitionFrames;
      if (flickering) {
        const printEnd = Math.round(transitionFrames * 0.75);
        if (frame < printEnd) {
          if (Math.floor(frame / FLICKER_BEAT_FRAMES) % 2 === 1) return null;
          const height = format.height * 0.3;
          const width = (height * size.width) / size.height;
          const border = format.height * 0.012;
          return (
            <div
              style={{
                position: "absolute",
                left: format.width * 0.6 - width / 2,
                top: format.height * 0.38 - height / 2,
                width,
                height,
                border: `${String(border)}px solid #F4F1EC`,
                boxShadow: "0 6px 30px rgba(0,0,0,0.45)",
                overflow: "hidden",
              }}
            >
              <Img
                src={src}
                style={{ width: "100%", height: "100%", objectFit: "cover", ...gradeStyle(props, segment.assetId) }}
                pauseWhenLoading
              />
            </div>
          );
        }
      }
      const blurPx = flickering
        ? interpolate(frame, [Math.round(transitionFrames * 0.75), transitionFrames], [28, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        : 0;

      /**
       * insetExpand: the photo enters slightly inset and settles out to full
       * bleed. Only meaningful on a hard cut — you cannot inset-expand out of
       * a dissolve, so it is ignored when the segment enters on a transition.
       */
      const useInset = segment.entry === "insetExpand" && segment.transitionIn.type === "cut";
      const insetFrames = 12;
      const inset = useInset
        ? interpolate(frame, [0, insetFrames], [0.055, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        : 0;
      const radius = useInset
        ? interpolate(frame, [0, insetFrames], [0.02, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        : 0;

      const graded = gradeStyle(props, segment.assetId);
      const filter = [graded.filter, blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : undefined]
        .filter((f) => f !== undefined)
        .join(" ");

      return (
        <AbsoluteFill style={{ backgroundColor: "#000" }}>
          <AbsoluteFill
            style={{
              transform: `scale(${String(1 - inset)})`,
              borderRadius: radius * format.width,
              overflow: "hidden",
            }}
          >
            <Img
              src={src}
              style={{ ...frameStyle(box, base), ...(filter === "" ? {} : { filter }) }}
              pauseWhenLoading
            />
          </AbsoluteFill>
          {segment.glow === true ? <Glow /> : <Vignette props={props} />}
        </AbsoluteFill>
      );
    }
  }
};

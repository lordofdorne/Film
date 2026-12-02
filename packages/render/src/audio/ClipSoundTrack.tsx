import { Audio } from "remotion";
import { resolveSrc } from "../assets/resolveSrc.js";
import { assetPath, type FilmProps } from "../props.js";
import { MediaSequence } from "../timing/MediaSequence.js";
import { msToFrame, visualWindows } from "../timing/windows.js";
import { dbToAmplitude } from "./envelope.js";

/**
 * The sound of the clips that keep it: the candid open, the keepsake being
 * handed over (`sound` on a b-roll segment).
 *
 * Its own track, like the answers and the asks, rather than unmuting the
 * picture: the picture layer stays silent by construction, so a crossfade can
 * never dip a sound, and every sound in the film is routed somewhere a person
 * can point to. The validator has already made sure nobody is talking over it.
 */
export const ClipSoundTrack = ({ props }: { readonly props: FilmProps }) => {
  const { fps } = props.format;
  return (
    <>
      {visualWindows(props.edl).flatMap(({ segment, fromFrame, durationInFrames }) =>
        segment.kind === "broll" && segment.sound !== undefined
          ? [
              <MediaSequence
                key={`clip-sound-${segment.id}`}
                from={fromFrame}
                durationInFrames={durationInFrames}
                name={`clip-sound:${segment.id}`}
              >
                <Audio
                  src={resolveSrc(assetPath(props, segment.assetId))}
                  trimBefore={msToFrame(segment.sourceInMs, fps)}
                  trimAfter={msToFrame(segment.sourceOutMs, fps)}
                  volume={dbToAmplitude(segment.sound.gainDb)}
                  pauseWhenBuffering
                />
              </MediaSequence>,
            ]
          : [],
      )}
    </>
  );
};

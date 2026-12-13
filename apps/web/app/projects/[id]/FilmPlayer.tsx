"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { observePlayback } from "./playbackProfile";
import { memo, useEffect, type RefObject } from "react";
import { FilmComposition, msToFrame, type FilmProps } from "@film/render/composition";

/**
 * The preview is the SAME composition the render worker uses: the identical
 * React tree, given the identical EDL. Only media playback differs, because a
 * browser plays video and a worker extracts frames.
 *
 * Its own module so the page can load it only when there is a film to show.
 *
 * Memoised: the page around it re-renders for every "Got it" and for Approve,
 * and the player has nothing new to draw for either. The props come from the
 * server and keep their identity until the page is refreshed.
 */
export const FilmPlayer = memo(function FilmPlayer({ props, player, onProfile }: {
  readonly props: FilmProps;
  readonly player: RefObject<PlayerRef | null>;
  readonly onProfile: (summary: string) => void;
}) {
  useEffect(() => {
    if (!player.current || new URLSearchParams(window.location.search).get("profile") !== "1") return;
    return observePlayback(player.current, props.format.fps, props.edl.visualSegments.map((s) => s.startMs), onProfile);
  }, [props, player, onProfile]);
  return (
    <Player
      ref={player}
      component={FilmComposition}
      inputProps={props}
      durationInFrames={msToFrame(props.edl.totalDurationMs, props.format.fps)}
      fps={props.format.fps}
      compositionWidth={props.format.width}
      compositionHeight={props.format.height}
      style={FULL_WIDTH}
      controls
      doubleClickToFullscreen
      acknowledgeRemotionLicense
    />
  );
});

const FULL_WIDTH = { width: "100%" } as const;

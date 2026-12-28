import type { EDL } from "@film/edl";

export type ReviewNote = {
  readonly code: "SHORT_SHOT" | "JUMP" | "FRAMING" | "AUDIO";
  readonly atMs: number;
  readonly message: string;
};

/** Surface the first example of each risk. Ignore deliberate cards and fades. */
export function reviewCut(edl: EDL, audio: ReadonlyMap<string, "quiet" | "silent">): ReviewNote[] {
  const notes = new Map<string, ReviewNote>();
  function flag(code: ReviewNote["code"], atMs: number, message: string) {
    if (!notes.has(code)) notes.set(code, { code, atMs, message });
  }
  let hold = 0;
  edl.visualSegments.forEach((shot, i) => {
    const prev = edl.visualSegments[i - 1];
    const cut = shot.transitionIn.type === "cut";
    if (cut && (shot.kind === "interview" || shot.kind === "broll" || shot.kind === "photo") &&
        shot.durationMs < 1_500) {
      flag("SHORT_SHOT", shot.startMs, "This shot lasts less than a second and a half. Check whether it feels rushed.");
    }
    if (cut && shot.kind === "interview" && prev?.kind === "interview" &&
        (prev.scale ?? 1) === (shot.scale ?? 1) && (prev.offsetX ?? 0) === (shot.offsetX ?? 0)) {
      if (shot.assetId === prev.assetId && Math.abs(shot.sourceInMs - prev.sourceOutMs) > 100) {
        flag("JUMP", shot.startMs, "The recording skips ahead in the same view. Watch for a sudden change in position.");
      }
    } else hold = shot.startMs;
    if (shot.kind === "interview" && shot.startMs + shot.durationMs - hold > 8_000) {
      flag("FRAMING", hold, "This camera angle stays the same for over eight seconds. Check that it holds your attention.");
    }
  });
  const audible = [
    ...edl.speechSegments,
    ...edl.promptSegments.filter((s) => "assetId" in s),
    ...edl.visualSegments.filter((s) => s.kind === "broll" && s.sound !== undefined),
  ].sort((a, b) => a.startMs - b.startMs);
  for (const shot of audible) {
    if (!("assetId" in shot) || !shot.assetId) continue;
    const risk = audio.get(shot.assetId);
    if (risk) flag("AUDIO", shot.startMs, risk === "silent"
      ? "This recording may have no sound. Listen here before approving."
      : "This recording was very quiet. Listen for background noise or hard-to-hear words.");
  }
  return [...notes.values()].sort((a, b) => a.atMs - b.atMs);
}

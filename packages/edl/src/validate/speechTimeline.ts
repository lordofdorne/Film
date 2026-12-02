import type { EDL } from "../schema/edl.js";
import { indexManifest } from "../schema/manifest.js";
import type { SpeechSegment } from "../schema/speech.js";
import type { ValidationContext } from "./context.js";
import type { IssueCollector } from "./issues.js";

/**
 * Unlike the visual track, the speech track is allowed to have gaps — silence
 * between answers is the point — but it may never overlap itself. Two people
 * talking at once is not something this form does, and if it ever is, it will
 * be an explicit feature rather than an accident of two segments colliding.
 */
export const checkSpeechTimeline = (
  edl: EDL,
  ctx: ValidationContext,
  c: IssueCollector,
): void => {
  const assets = indexManifest(ctx.manifest);
  const segments = edl.speechSegments;

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (s === undefined) continue;
    const path = `speechSegments[${i}]`;
    const end = s.startMs + s.durationMs;

    if (i > 0) {
      const prev = segments[i - 1];
      if (prev !== undefined) {
        if (s.startMs < prev.startMs) {
          c.error(
            "SPEECH_NOT_SORTED",
            `${path}.startMs`,
            `startMs ${s.startMs} precedes previous segment's ${prev.startMs}`,
          );
        } else if (s.startMs < prev.startMs + prev.durationMs) {
          c.error(
            "SPEECH_OVERLAP",
            `${path}.startMs`,
            `starts at ${s.startMs}ms while "${prev.id}" runs to ` +
              `${prev.startMs + prev.durationMs}ms`,
          );
        }
      }
    }

    if (end > edl.totalDurationMs) {
      c.error(
        "SPEECH_OUTSIDE_TIMELINE",
        `${path}.durationMs`,
        `runs to ${end}ms, past totalDurationMs ${edl.totalDurationMs}ms`,
      );
    }

    const span = s.sourceOutMs - s.sourceInMs;
    if (span !== s.durationMs) {
      c.error(
        "SOURCE_SPAN_MISMATCH",
        `${path}.sourceOutMs`,
        `source span ${span}ms does not equal durationMs ${s.durationMs}ms`,
      );
    }

    const asset = assets.get(s.assetId);
    if (asset?.durationMs !== undefined && s.sourceOutMs > asset.durationMs) {
      c.error(
        "SOURCE_RANGE_OUTSIDE_ASSET",
        `${path}.sourceOutMs`,
        `reads to ${s.sourceOutMs}ms of asset "${s.assetId}", which is ${asset.durationMs}ms long`,
      );
    }

    let previousEnd = -1;
    s.captions.forEach((w, k) => {
      const wPath = `${path}.captions[${k}]`;
      if (w.endMs > s.durationMs) {
        c.error(
          "CAPTION_OUT_OF_BOUNDS",
          `${wPath}.endMs`,
          `word "${w.text}" ends at ${w.endMs}ms, past the segment's ${s.durationMs}ms; ` +
            "caption times are relative to the segment and start at zero",
        );
      }
      if (w.startMs < previousEnd) {
        c.error(
          "CAPTION_NOT_SORTED",
          `${wPath}.startMs`,
          `word "${w.text}" starts at ${w.startMs}ms, overlapping the previous word ` +
            `which ends at ${previousEnd}ms`,
        );
      }
      previousEnd = w.endMs;
    });

    if (s.emphasis !== undefined) {
      const n = s.captions.length;
      if (s.emphasis.endWord >= n) {
        c.error(
          "EMPHASIS_OUT_OF_RANGE",
          `${path}.emphasis.endWord`,
          `word index ${s.emphasis.endWord} is past the last caption (${n - 1})`,
        );
      }
    }

    // Key lines: inside the captions, in order, never sharing a word.
    let lastEnd = -1;
    (s.keyLines ?? []).forEach((line, k) => {
      const linePath = `${path}.keyLines[${k}]`;
      if (line.startWord > line.endWord || line.endWord >= s.captions.length) {
        c.error(
          "KEY_LINE_INVALID",
          linePath,
          `words ${line.startWord}-${line.endWord} are not a range inside the ${s.captions.length} captions`,
        );
      } else if (line.startWord <= lastEnd) {
        c.error("KEY_LINE_INVALID", linePath, "key lines must be in order and must not share words");
      }
      lastEnd = Math.max(lastEnd, line.endWord);
    });

    checkHighlights(s, path, c);
  }
};

/**
 * Highlights: a real range of this segment's words, inside the segment, never
 * overlapping each other, and timed so the words they show are said while
 * they are up. A treatment that reveals words as they are spoken would
 * otherwise sit there empty, or never reach its last word.
 */
const checkHighlights = (s: SpeechSegment, path: string, c: IssueCollector): void => {
  const sorted = [...(s.highlights ?? [])]
    .map((h, k) => ({ h, k }))
    .sort((a, b) => a.h.startMs - b.h.startMs);
  let previousEnd = -1;
  for (const { h, k } of sorted) {
    const hPath = `${path}.highlights[${k}]`;
    const end = h.startMs + h.durationMs;
    if (h.startWord > h.endWord || h.endWord >= s.captions.length) {
      c.error(
        "HIGHLIGHT_INVALID",
        hPath,
        `words ${h.startWord}-${h.endWord} are not a range inside the ${s.captions.length} captions`,
      );
      continue;
    }
    if (h.treatment === "word" && h.startWord !== h.endWord) {
      c.error("HIGHLIGHT_INVALID", hPath, "a one-word highlight must show exactly one word");
    }
    if (end > s.durationMs) {
      c.error(
        "HIGHLIGHT_INVALID",
        hPath,
        `ends at ${end}ms, past the end of its segment (${s.durationMs}ms); the voice must carry it`,
      );
    }
    if (h.startMs < previousEnd) {
      c.error("HIGHLIGHT_INVALID", hPath, `overlaps the highlight before it, which ends at ${previousEnd}ms`);
    }
    previousEnd = Math.max(previousEnd, end);

    const first = s.captions[h.startWord];
    const last = s.captions[h.endWord];
    if (first === undefined || last === undefined) continue;
    const spoken = h.treatment === "build" || h.treatment === "sideBarLetters";
    if (spoken && (first.startMs < h.startMs || last.startMs >= end)) {
      c.error(
        "HIGHLIGHT_INVALID",
        hPath,
        `its words are said from ${first.startMs}ms to ${last.startMs}ms, outside its ` +
          `${h.startMs}-${end}ms window, so they cannot appear as they are said`,
      );
    } else if (!spoken && (last.endMs <= h.startMs || first.startMs >= end)) {
      c.error(
        "HIGHLIGHT_INVALID",
        hPath,
        `its words (${first.startMs}-${last.endMs}ms) are not said while it is up (${h.startMs}-${end}ms)`,
      );
    }
  }
};

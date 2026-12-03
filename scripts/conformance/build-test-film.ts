/**
 * Builds a stand-in film that goes through the real editor, for measuring.
 *
 *   tsx scripts/conformance/build-test-film.ts [template-version]
 *
 * Writes project/conformance/ (gitignored), which scripts/render-project.ts
 * renders like any other project. Nothing in it is anybody's real recording:
 *
 *   - Answers are spoken by the Mac's built-in voice (`say`) from neutral
 *     sentences, with breaths between sentences and a longer thinking pause
 *     every third, so the speech detector and the editor see something shaped
 *     like a person talking. Word times come from where each sentence was
 *     placed, spread across its words, as an untimed transcript would be.
 *   - Picture is a synthetic room laid out like the reference's wide shot
 *     (figure on the left third, lamp top right, wall in the centre). The
 *     question id and a running timecode are burned in.
 *   - Photos, b-roll and the music bed are the existing generated fixtures.
 *
 * Speech and levels are measured with the same functions ingest uses, so the cut is the one
 * compose would make from these takes. The point is a film whose measurements
 * move only when the editor or the renderer changes, so each block can be
 * compared against the reference with scripts/reference/compare.py.
 */
import { execFile } from "node:child_process";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { AssetManifestSchema, validateEdl, type AssetEntry, type MusicTrackInfo } from "@film/edl";
import { editorFor, type IngestedAnswer, type StillAsset } from "@film/editors";
import { getFormat } from "@film/formats";
import { PLACEHOLDER_TRACK, resolveTrack } from "@film/music";
import { detectSpeechRuns, ffmpeg, measureLevels, probe } from "@film/pipeline";
import { getTemplate, questionCardIds, toConformance, type SubjectData } from "@film/templates";

import { FIXTURES_DIR, generateFixtures } from "../generate-fixtures.js";

const run = promisify(execFile);

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PROJECT = join(ROOT, "project", "conformance");
const MEDIA = join(PROJECT, "media");
const WORK = join(PROJECT, ".work");

const log = (message: string): void => {
  process.stdout.write(`${message}\n`);
};

/** Neutral sentences. Nothing here is anybody's words. */
const SENTENCES = [
  "We grew up in a small house by the river.",
  "My mother kept the kettle on all day long for anyone who came by.",
  "Nobody ever left that kitchen hungry.",
  "When I was twelve we moved to the city and everything changed.",
  "I missed the river more than I can say.",
  "But the city taught me how to work hard.",
  "Every job I ever had, I gave it everything I had.",
  "That is the thing I would tell anyone who is listening.",
  "Give it everything, and be kind while you do it.",
  "The people around you matter more than anything you will ever own.",
  "I have been lucky, and I know it.",
  "Some days were hard, and we got through them together.",
];

/**
 * How many sentences each question gets: a short identity, longer answers.
 * life-advice@2's four answers run as long as the reference's (§2): the
 * family answer about twice the others.
 */
const SENTENCES_FOR = (version: number, questionId: string): number => {
  if (questionId.startsWith("identity_")) return 1;
  if (questionId.startsWith("bonus")) return 2;
  if (version >= 2) {
    const v2: Record<string, number> = {
      identity: 3,
      longevity: 8,
      greatest_lesson: 8,
      advice_for_young_people: 10,
      meaning_of_group: 19,
    };
    return v2[questionId] ?? 6;
  }
  return 6;
};

/**
 * Which generated fixture stands in for each slot. The fixtures were made for
 * life-advice@1; v2's slots borrow them by what they show.
 */
const PHOTO_FIXTURE: Record<string, string> = {
  photo_early: "photo_early",
  photo_personality: "photo_personality",
  photo_group: "photo_group",
  keepsake: "keepsake",
};
const BROLL_FIXTURE: Record<string, string> = {
  video_environment: "environment",
  video_group: "group",
  video_personality: "personality",
  video_candid: "personality",
  video_family: "group",
  video_family_more: "environment",
};

const SUBJECT: SubjectData = {
  subjectName: "Ada Stand-In",
  displayName: "Ada",
  age: 88,
  relationshipLabel: "grandmother",
  interviewerName: "Sam",
  interviewerRelationship: "grandson",
};

type Placed = { readonly text: string; readonly startMs: number; readonly endMs: number };

/** Speak one answer into a 48 kHz mono WAV and say where each sentence landed. */
const speak = async (questionId: string, sentenceCount: number, offset: number, leadMs: number): Promise<{
  readonly wav: string;
  readonly placed: Placed[];
}> => {
  const parts: string[] = [];
  const placed: Placed[] = [];
  let t = leadMs;
  const silence = async (ms: number): Promise<void> => {
    const path = join(WORK, `${questionId}-gap-${String(parts.length)}.wav`);
    await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", String(ms / 1000), path]);
    parts.push(path);
  };
  await silence(leadMs);
  for (let s = 0; s < sentenceCount; s++) {
    const text = SENTENCES[(offset + s) % SENTENCES.length] ?? "";
    const aiff = join(WORK, `${questionId}-${String(s)}.aiff`);
    const wav = join(WORK, `${questionId}-${String(s)}.wav`);
    await run("say", ["-o", aiff, text]);
    await ffmpeg(["-i", aiff, "-ar", "48000", "-ac", "1", wav]);
    const { durationMs } = await probe(wav);
    parts.push(wav);
    placed.push({ text, startMs: t, endMs: t + durationMs });
    t += durationMs;
    const gap = s % 3 === 2 ? 1_400 : 450;
    await silence(gap);
    t += gap;
  }
  const list = join(WORK, `${questionId}.txt`);
  await writeFile(list, parts.map((p) => `file '${p}'`).join("\n"));
  const wav = join(WORK, `${questionId}.wav`);
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", wav]);
  return { wav, placed };
};

/** The synthetic room, with the answer as its sound, normalised as ingest would. */
const film = async (questionId: string, wav: string, out: string): Promise<void> => {
  const { durationMs } = await probe(wav);
  const seconds = (durationMs + 800) / 1000;
  const font = "/System/Library/Fonts/Supplemental/Arial.ttf";
  /**
   * A room laid out like the reference's wide shot: the figure on the left
   * third, a lamp top right, plain wall in the centre. Its colour numbers
   * describe this room, not a real one, which is why compare.py leaves the
   * scene-dependent rows out of a synthetic film's score.
   */
  const picture = [
    `color=c=0x7a6650:s=1920x1080:r=30:d=${seconds.toFixed(2)},format=yuv420p,` +
      [
        "drawbox=x=0:y=880:w=1920:h=200:color=0x4a3a2e:t=fill",
        "drawbox=x=1480:y=170:w=170:h=210:color=0xe8d4a8:t=fill",
        "drawbox=x=1540:y=380:w=40:h=330:color=0x2a211b:t=fill",
        "drawbox=x=380:y=330:w=360:h=380:color=0x2e2620:t=fill",
        "drawbox=x=480:y=200:w=160:h=180:color=0xb08a6a:t=fill",
        `drawtext=fontfile=${font}:text='${questionId}':x=40:y=40:fontsize=36:fontcolor=white@0.6`,
        `drawtext=fontfile=${font}:text='%{pts\\:hms}':x=40:y=90:fontsize=30:fontcolor=white@0.6`,
      ].join(",") +
      "[v]",
  ].join(";");
  await ffmpeg([
    "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono",
    "-i", wav,
    "-filter_complex", `${picture};[1:a]loudnorm=I=-16:TP=-1.5:LRA=11,apad[a]`,
    "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-t", seconds.toFixed(2), "-movflags", "+faststart",
    out,
  ]);
};

const main = async (): Promise<void> => {
  const version = Number(process.argv[2] ?? "1");
  const template = getTemplate("life-advice", version);
  const format = getFormat(template.defaultFormatId);

  await rm(PROJECT, { recursive: true, force: true });
  for (const dir of ["interview", "photo", "broll", "music"]) {
    await mkdir(join(MEDIA, dir), { recursive: true });
  }
  await mkdir(WORK, { recursive: true });
  await generateFixtures({ quiet: true });

  log(`\x1b[1m1/3  Speaking ${String(template.questions.length)} answers\x1b[0m`);
  const assets: AssetEntry[] = [];
  const answers: IngestedAnswer[] = [];
  let offset = 0;
  for (const question of template.questions) {
    const count = SENTENCES_FOR(version, question.id);
    // v2 shows most questions over the quiet start of the take, as somebody
    // filming alone reads the question before answering.
    const { wav, placed } = await speak(question.id, count, offset, version >= 2 ? 3_500 : 600);
    offset += count;
    const assetId = `asset_iv_${question.id}`;
    const out = join(MEDIA, "interview", `${assetId}.mp4`);
    await film(question.id, wav, out);
    const info = await probe(out);
    // Measured on the un-normalised speech, as ingest measures the original.
    const runs = (await detectSpeechRuns(wav)).map((r) => ({
      startMs: Math.min(r.startMs, info.durationMs),
      endMs: Math.min(r.endMs, info.durationMs),
    }));
    const words = placed.flatMap((p) => {
      const list = p.text.split(/\s+/);
      const each = (p.endMs - p.startMs) / list.length;
      return list.map((text, i) => ({
        text,
        startMs: Math.round(p.startMs + i * each),
        endMs: Math.round(p.startMs + (i + 1) * each),
      }));
    });
    const levels = await measureLevels(out, { still: false });
    assets.push({
      id: assetId,
      kind: "interview",
      questionId: question.id,
      durationMs: info.durationMs,
      width: info.width,
      height: info.height,
      ...(levels === null ? {} : { levels }),
    });
    answers.push({
      questionId: question.id,
      assetId,
      durationMs: info.durationMs,
      runs,
      spoken: placed.map((p) => p.text).join(" "),
      words,
    });
    log(`  ${question.id.padEnd(24)} ${(info.durationMs / 1000).toFixed(1)}s, ${String(runs.length)} speech run(s)`);
  }

  log("\x1b[1m2/3  Photos, b-roll and music from the fixtures\x1b[0m");
  const stills: StillAsset[] = [];
  const slots = [...template.photoSlots, ...template.videoSlots, ...template.optionalSlots];
  const photoSlots = slots.map((s) => s.id).filter((id) => PHOTO_FIXTURE[id] !== undefined && BROLL_FIXTURE[id] === undefined);
  for (const slotId of photoSlots) {
    const assetId = `asset_${slotId}`;
    const out = join(MEDIA, "photo", `${assetId}.jpg`);
    await cp(join(FIXTURES_DIR, "photo", `asset_${PHOTO_FIXTURE[slotId] ?? slotId}.jpg`), out);
    const info = await probe(out);
    const levels = await measureLevels(out, { still: true });
    assets.push({ id: assetId, kind: "photo", slotId, width: info.width, height: info.height, ...(levels === null ? {} : { levels }) });
    stills.push({ assetId, slotId });
  }
  const brollAssetIds: Record<string, string> = {};
  for (const slotId of slots.map((s) => s.id).filter((id) => BROLL_FIXTURE[id] !== undefined)) {
    const assetId = `asset_broll_${slotId.replace("video_", "")}`;
    const out = join(MEDIA, "broll", `${assetId}.mp4`);
    const fixture = join(FIXTURES_DIR, "broll", `asset_broll_${BROLL_FIXTURE[slotId] ?? ""}.mp4`);
    // The fixtures are 12 s; a gathering is filmed for a minute or so (the
    // slot's own `take`), so the family clips are looped out to that.
    const loopTo = slotId.startsWith("video_family") ? (slots.find((x) => x.id === slotId)?.take?.goodTo ?? 0) : 0;
    if (loopTo > 12) {
      await ffmpeg(["-stream_loop", "-1", "-i", fixture, "-t", String(loopTo), "-c", "copy", out]);
    } else {
      await cp(fixture, out);
    }
    const info = await probe(out);
    const levels = await measureLevels(out, { still: false });
    assets.push({ id: assetId, kind: "video", slotId, durationMs: info.durationMs, width: info.width, height: info.height, ...(levels === null ? {} : { levels }) });
    brollAssetIds[slotId] = assetId;
  }
  await cp(
    join(FIXTURES_DIR, "music", `${PLACEHOLDER_TRACK.id}.wav`),
    join(MEDIA, "music", `${PLACEHOLDER_TRACK.id}.wav`),
  );
  const track: MusicTrackInfo = {
    id: PLACEHOLDER_TRACK.id,
    durationMs: PLACEHOLDER_TRACK.durationMs,
    beatGridMs: PLACEHOLDER_TRACK.beatGridMs,
    cues: PLACEHOLDER_TRACK.cues,
    licenseRef: PLACEHOLDER_TRACK.licenseRef,
    usage: PLACEHOLDER_TRACK.usage,
    available: PLACEHOLDER_TRACK.available,
  };

  log("\x1b[1m3/3  Composing with the template's editor\x1b[0m");
  const manifest = AssetManifestSchema.parse({ assets });
  const { edl, notes } = editorFor(template).edit({
    projectId: "c0f0c0f0-0000-4000-8000-000000000001",
    template,
    answers,
    stills,
    brollAssetIds,
    assetDurationMs: Object.fromEntries(
      assets.flatMap((a) => (a.durationMs === undefined ? [] : [[a.id, a.durationMs] as const])),
    ),
    track,
    // Chosen the way compose chooses them: the roles that get a card, worded
    // for this subject.
    promptQuestionIds: questionCardIds(template, SUBJECT),
    assetSize: Object.fromEntries(
      assets.flatMap((a) => ("width" in a ? [[a.id, { width: a.width, height: a.height }] as const] : [])),
    ),
    frame: { width: format.width, height: format.height },
  });
  for (const note of notes) log(`  note: ${note}`);

  const result = validateEdl(edl, {
    manifest,
    format,
    conformance: toConformance(template),
    resolveMusicTrack: (id: string) => (id === track.id ? track : resolveTrack(id)),
    allowPlaceholderMusic: true,
  });
  for (const w of result.warnings) log(`  warn: ${w.code} at ${w.path}: ${w.message}`);
  if (!result.ok) {
    throw new Error(`composed EDL failed validation:\n${result.errors.map((e) => `  ${e.code} at ${e.path}: ${e.message}`).join("\n")}`);
  }

  await writeFile(join(PROJECT, "edl.json"), `${JSON.stringify(result.edl, null, 2)}\n`);
  await writeFile(join(PROJECT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(join(PROJECT, "subject.json"), `${JSON.stringify(SUBJECT, null, 2)}\n`);
  await writeFile(join(PROJECT, "music-track.json"), `${JSON.stringify(track, null, 2)}\n`);
  await rm(WORK, { recursive: true, force: true });

  const total = result.edl.totalDurationMs / 1000;
  log(`\nComposed ${String(result.edl.visualSegments.length)} visual segments, ${total.toFixed(1)}s -> ${PROJECT}`);
};

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
  process.exit(1);
});

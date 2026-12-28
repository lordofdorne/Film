/**
 * A film from saved recordings, so testing a change needs no filming.
 *
 *   pnpm film:test                     cut the standing test film again, with the code as it is
 *   pnpm film:test --fresh             make it anew from the clips: ingest, transcribe, everything
 *   pnpm film:test --render            and render it, to out/test-<set>.mp4
 *   pnpm film:test --set <name>        another set of clips (default: standard)
 *   pnpm film:test save <film id> <name>   keep a film's own recordings as a set
 *
 * A set is clips/<name>/: film.json and one file per capture step, named for
 * the step (longevity.mov, photo_early.jpg). Recordings of real people, so
 * clips/ is ignored by git, and this always uses the local store: they are
 * never sent to R2.
 *
 * Everything a customer's film goes through happens here by the same
 * functions, in this process, with no worker or site running. The one thing
 * skipped is the browser: `pnpm camera:test` covers recording and uploading.
 *
 * The film keeps its id between cuts, so its page is one address to reload.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { approveVersion, createDb, edlVersions, projects, renders, stageExecutions, users, type Db } from "@film/db";
import { reviewCut } from "@film/editors";
import { EdlSchema, type EDL } from "@film/edl";
import { planProject } from "@film/pipeline";
import {
  attachUpload,
  deleteFilm,
  ensureAnonymousOwner,
  finishCapture,
  loadWalkthrough,
  prepareUpload,
  saveDetail,
  startCapture,
  type CaptureDeps,
} from "@film/pipeline/capture";
import { storeFromEnv } from "@film/storage";
import { getTemplate } from "@film/templates";
import { and, desc, eq } from "drizzle-orm";

import { handleJob } from "../apps/worker/src/handlers.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLIPS = join(ROOT, "clips");
const TRACK = process.env["CAPTURE_BED_TRACK_ID"] ?? "temp-end-of-august";
const SITE = process.env["TEST_FILM_SITE"] ?? "http://localhost:3400";

const TYPES: Readonly<Record<string, string>> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

type FilmFile = {
  readonly templateId: string;
  readonly templateVersion: number;
  /** Typed answers by field id, as a customer would type them. */
  readonly details: Readonly<Record<string, string>>;
  /** Whose film it is, so its page opens for whoever is signed in as them. */
  readonly ownerId?: string;
  /** The standing test film this set last made. */
  readonly filmId?: string;
};

const say = (line = ""): void => {
  process.stdout.write(`${line}\n`);
};
const at = (ms: number): string => `${String(Math.floor(ms / 60_000))}:${(ms / 1000 % 60).toFixed(1).padStart(4, "0")}`;

const setDir = (name: string): string => {
  if (!/^[\w-]+$/.test(name)) throw new Error(`"${name}" is not a name for a set of clips`);
  return join(CLIPS, name);
};
const readSet = async (name: string): Promise<FilmFile> => {
  const raw = await readFile(join(setDir(name), "film.json"), "utf8").catch(() => null);
  if (raw === null) throw new Error(`no clips in clips/${name} — make a set with: pnpm film:test save <film id> ${name}`);
  return JSON.parse(raw) as FilmFile;
};
const writeSet = async (name: string, film: FilmFile): Promise<void> => {
  await writeFile(join(setDir(name), "film.json"), `${JSON.stringify(film, null, 2)}\n`);
};

const must = <T extends { readonly ok: boolean }>(result: T, what: string): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error(`${what}: ${(result as unknown as { error: string }).error}`);
  return result as Extract<T, { ok: true }>;
};

/** Keep a film's recordings and typed answers as a set. */
const save = async (deps: CaptureDeps, projectId: string, name: string): Promise<void> => {
  const walkthrough = await loadWalkthrough(deps, projectId);
  const [project] = await deps.db.select().from(projects).where(eq(projects.id, projectId));
  if (walkthrough === null || project === undefined) throw new Error("no such film");
  await mkdir(CLIPS, { recursive: true });
  // Refuses a name already used: a set is somebody's recordings.
  await mkdir(setDir(name));

  const details: Record<string, string> = {};
  let kept = 0;
  for (const step of walkthrough.steps) {
    if (step.kind === "detail") {
      if (step.value !== null && step.field?.target !== "owner") details[step.id] = String(step.value);
    } else if (step.asset !== null) {
      const bytes = await deps.store.get(step.asset.storageKey);
      await writeFile(join(setDir(name), `${step.id}${extname(step.asset.storageKey)}`), bytes);
      kept += 1;
    }
  }
  await writeSet(name, {
    templateId: project.templateId,
    templateVersion: project.templateVersion,
    details,
    ownerId: project.ownerId,
  });
  say(`saved ${String(kept)} recordings to clips/${name}`);
};

/** A new film from a set, through the steps a customer goes through. */
const create = async (deps: CaptureDeps, name: string, film: FilmFile): Promise<string> => {
  const owned =
    film.ownerId === undefined
      ? []
      : await deps.db.select({ id: users.id }).from(users).where(eq(users.id, film.ownerId));
  const ownerId = owned[0]?.id ?? (await ensureAnonymousOwner(deps.db));
  const { projectId } = must(
    await startCapture(deps, { ownerId, templateId: film.templateId, templateVersion: film.templateVersion }),
    "starting the film",
  );
  // Remembered before anything can fail, so the next run clears it away.
  await writeSet(name, { ...film, filmId: projectId });

  for (const [fieldId, value] of Object.entries(film.details)) {
    must(await saveDetail(deps, { projectId, fieldId, value }), fieldId);
  }
  for (const file of (await readdir(setDir(name))).sort()) {
    const contentType = TYPES[extname(file).toLowerCase()];
    if (contentType === undefined) continue;
    const stepId = basename(file, extname(file));
    const upload = must(await prepareUpload(deps, { projectId, stepId, contentType }), file);
    await deps.store.put(upload.key, await readFile(join(setDir(name), file)), { contentType: upload.contentType });
    must(await attachUpload(deps, { projectId, stepId, ...upload }), file);
  }

  const missing = (await loadWalkthrough(deps, projectId))?.missing ?? [];
  if (missing.length > 0) throw new Error(`clips/${name} has nothing for: ${missing.join(", ")}`);
  must(await finishCapture(deps, projectId, TRACK), "making the film");
  return projectId;
};

/**
 * Run whatever the dispatcher says is next, until `done`.
 *
 * Delivery is left out: a test film is nobody's email. A worker running at the
 * same time is fine — a stage is claimed once, and this waits for the other.
 */
const run = async (deps: CaptureDeps, projectId: string, minutes: number, done: () => Promise<boolean>): Promise<void> => {
  const signal = new AbortController().signal;
  const deadline = Date.now() + minutes * 60_000;
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error(`gave up after ${String(minutes)} minutes`);
    const { jobs, blocked } = await planProject(deps.db, projectId);
    const next = jobs.filter((job) => job.stage !== "deliver");
    if (next.length === 0) {
      if (blocked.length > 0) throw new Error(`the film cannot go on:\n  ${blocked.join("\n  ")}`);
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      continue;
    }
    for (let i = 0; i < next.length; i += 3) {
      await Promise.all(next.slice(i, i + 3).map((job) => handleJob({ ...deps, signal }, job)));
    }
  }
};

type Cut = { readonly id: string; readonly version: number; readonly edl: EDL };

const latestCut = async (db: Db, projectId: string): Promise<Cut | null> => {
  const [row] = await db
    .select()
    .from(edlVersions)
    .where(eq(edlVersions.projectId, projectId))
    .orderBy(desc(edlVersions.version))
    .limit(1);
  return row === undefined ? null : { id: row.id, version: row.version, edl: EdlSchema.parse(row.doc) };
};

/** What moved between two cuts, shot by shot. */
const changes = (before: EDL, after: EDL): string[] => {
  const lines: string[] = [];
  for (const [label, was, is] of [
    ["picture", before.visualSegments, after.visualSegments],
    ["voice", before.speechSegments, after.speechSegments],
  ] as const) {
    const old = new Map(was.map((s) => [s.id, s as unknown as Record<string, unknown>]));
    for (const segment of is) {
      const now = segment as unknown as Record<string, unknown>;
      const then = old.get(segment.id);
      old.delete(segment.id);
      if (then === undefined) {
        lines.push(`+ ${at(segment.startMs)}  ${label} ${segment.id}`);
        continue;
      }
      const moved = [...new Set([...Object.keys(then), ...Object.keys(now)])].filter(
        (key) => key !== "captions" && JSON.stringify(then[key]) !== JSON.stringify(now[key]),
      );
      // Starting later because something before it grew is not a change to it.
      if (moved.some((key) => key !== "startMs")) {
        lines.push(`~ ${at(segment.startMs)}  ${label} ${segment.id}: ${moved.join(", ")}`);
      }
    }
    for (const [id, gone] of old) lines.push(`- ${at(Number(gone["startMs"]))}  ${label} ${id}`);
  }
  if (JSON.stringify(before.audio) !== JSON.stringify(after.audio)) lines.push("~ the music's levels or timing");
  return lines;
};

const main = async (): Promise<void> => {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    allowPositionals: true,
    options: {
      set: { type: "string", default: "standard" },
      fresh: { type: "boolean", default: false },
      render: { type: "boolean", default: false },
    },
  });
  // Before the store is made: recordings of people stay on this machine.
  process.env["R2_ACCOUNT_ID"] = "";
  const { db, pool } = createDb("worker");
  const deps: CaptureDeps = { db, store: storeFromEnv() };

  try {
    if (positionals[0] === "save") {
      const [, projectId, name] = positionals;
      if (projectId === undefined || name === undefined) throw new Error("pnpm film:test save <film id> <name>");
      await save(deps, projectId, name);
      return;
    }
    if (positionals.length > 0) throw new Error(`"${positionals.join(" ")}" is not something this does`);

    const started = Date.now();
    const name = values.set;
    const film = await readSet(name);
    const statusOf = async (id: string): Promise<string | undefined> =>
      (await db.select({ status: projects.status }).from(projects).where(eq(projects.id, id)))[0]?.status;

    const standing = film.filmId === undefined ? undefined : await statusOf(film.filmId);
    let projectId: string;
    let before: Cut | null = null;
    if (film.filmId !== undefined && standing === "awaiting_approval" && !values.fresh) {
      projectId = film.filmId;
      before = await latestCut(db, projectId);
      // Forget that it was cut, so the dispatcher asks for it again.
      await db
        .delete(stageExecutions)
        .where(and(eq(stageExecutions.projectId, projectId), eq(stageExecutions.stage, "compose")));
      say(`cutting the "${name}" film again`);
    } else {
      // An approved film is kept, as a customer's is; any other is replaced.
      if (film.filmId !== undefined && standing !== undefined) {
        before = await latestCut(db, film.filmId);
        await deleteFilm(deps, film.filmId);
      }
      say(`making a film from clips/${name}`);
      projectId = await create(deps, name, film);
    }

    // Not "a higher version": compose keeps the version when nothing changed.
    await run(deps, projectId, 10, async () => {
      const [row] = await db
        .select({ status: stageExecutions.status })
        .from(stageExecutions)
        .where(and(eq(stageExecutions.projectId, projectId), eq(stageExecutions.stage, "compose")));
      return row?.status === "succeeded";
    });
    const cut = await latestCut(db, projectId);
    if (cut === null) throw new Error("there is no cut");

    say();
    say(`${at(cut.edl.totalDurationMs)} long, ${String(cut.edl.visualSegments.length)} shots, cut ${String(cut.version)}`);
    if (before !== null) {
      const moved = changes(before.edl, cut.edl);
      say(moved.length === 0 ? "the same cut as last time" : `changed since last time (it was ${at(before.edl.totalDurationMs)}):`);
      for (const line of moved) say(`  ${line}`);
    }
    const notes = reviewCut(cut.edl, new Map());
    say(notes.length === 0 ? "nothing to check" : "to check:");
    for (const note of notes) say(`  ${at(note.atMs)}  ${note.message}`);

    if (values.render) {
      const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
      if (project === undefined) throw new Error("the film went away");
      const outcome = await approveVersion(db, {
        projectId,
        edlVersionId: cut.id,
        approvedBy: "pnpm film:test",
        formatId: getTemplate(project.templateId, project.templateVersion).defaultFormatId,
      });
      if (!outcome.ok) throw new Error(outcome.message);
      const rendered = async (): Promise<string | null> =>
        (await db.select().from(renders).where(eq(renders.id, outcome.renderId)))[0]?.outputKey ?? null;
      say("\nrendering — several minutes");
      await run(deps, projectId, 60, async () => (await rendered()) !== null);
      const key = await rendered();
      if (key === null) throw new Error("there is no render");
      const out = join(ROOT, "out", `test-${name}.mp4`);
      await mkdir(join(ROOT, "out"), { recursive: true });
      await writeFile(out, await deps.store.get(key));
      say(`\nout/test-${name}.mp4`);
    }

    say(`\nwatch it (with pnpm site:test running): ${SITE}/projects/${projectId}`);
    say(`took ${String(Math.round((Date.now() - started) / 1000))} s`);
  } finally {
    await pool.end();
  }
};

main().catch((error: unknown) => {
  process.stderr.write(`\n${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});

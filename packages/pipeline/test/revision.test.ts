import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { expect, it, vi } from "vitest";
import { approveVersion, latestEdlVersion } from "@film/db";
import { fittedAnswers } from "@film/editors";
import { PLACEHOLDER_TRACK } from "@film/music";
import { EdlSchema } from "@film/edl";
import * as schema from "../../db/src/schema/tables.js";
import { talk } from "../../editors/test/talk.js";
import { restorePassage, previewAnswers } from "../src/revision.js";
import { composeCut } from "../src/stages/compose.js";
import { loadAssets } from "../src/stages/context.js";
import { MUSIC_BED_SLOT } from "../src/model.js";

it("restores omitted speech in a new cut, rejects stale edits and locks approval to that version", async () => {
  const pool = new pg.Pool({
    connectionString: process.env["TEST_DATABASE_URL"] ?? "postgres://postgres:film@localhost:55432/film",
  });
  const db = drizzle(pool, { schema });
  const rollback = new Error("discard fixture");
  vi.stubEnv("ALLOW_UNLICENSED_MUSIC", "1");
  try {
    await db.transaction(async (tx) => {
      const ownerId = randomUUID();
      const projectId = randomUUID();
      await tx.insert(schema.users).values({ id: ownerId, email: ownerId + "@example.com" });
      const [project] = await tx.insert(schema.projects).values({
        id: projectId, ownerId, templateId: "life-advice", templateVersion: 2,
        subjectData: { subjectName: "Example", displayName: "Example", age: 82 },
        status: "awaiting_approval",
      }).returning();
      const base = { projectId, storageKey: "test", normalisedKey: "test" };
      const size = { width: 1920, height: 1080 };
      for (const questionId of ["identity", "longevity", "greatest_lesson", "advice_for_young_people", "meaning_of_group"]) {
        const t = talk(questionId === "identity" ? 3 : 16, { startMs: 4000 });
        await tx.insert(schema.assets).values({
          ...base, kind: "interview", questionId,
          qcMetrics: { ...size, durationMs: t.durationMs, speechRuns: t.runs },
          selection: { spoken: t.text, words: t.words },
        });
      }
      for (const slotId of ["video_candid", "video_family", "photo_early", "photo_group", "keepsake"]) {
        await tx.insert(schema.assets).values({
          ...base, kind: slotId.startsWith("video") ? "video" : "photo", slotId,
          qcMetrics: { ...size, durationMs: 70_000 },
        });
      }
      await tx.insert(schema.assets).values({
        ...base, kind: "audio", slotId: MUSIC_BED_SLOT, qcMetrics: { musicTrack: PLACEHOLDER_TRACK },
      });
      const rows = await loadAssets(tx, projectId);
      const answers = previewAnswers(rows);
      const { doc } = composeCut(project!, rows);
      const [first] = await tx.insert(schema.edlVersions).values({
        projectId, version: 1, doc, author: "compose",
      }).returning();
      const answer = fittedAnswers(doc, answers).find((a) => a.questionId === "greatest_lesson")!;
      const restore = (version: string, index: number) =>
        restorePassage(tx, projectId, version, answer.questionId, index);
      expect(await restore(first!.id, 99)).toBe(false);
      expect(await restore(first!.id, 0)).toBe(true);
      expect(await restore(first!.id, 0)).toBe(false);
      const latest = await latestEdlVersion(tx, projectId);
      expect(latest?.version).toBe(2);
      const versions = await tx.select().from(schema.edlVersions)
        .where(eq(schema.edlVersions.projectId, projectId));
      const revised = EdlSchema.parse(versions.find((v) => v.version === 2)?.doc);
      const after = fittedAnswers(revised, answers).find((a) => a.questionId === answer.questionId);
      expect(after?.omitted ?? []).not.toContainEqual(answer.omitted[0]);
      expect(after?.keptWords ?? answer.totalWords).toBeGreaterThan(answer.keptWords);
      const approve = (edlVersionId: string) =>
        approveVersion(tx, { projectId, edlVersionId, approvedBy: ownerId, formatId: "landscape-classic" });
      expect(await approve(first!.id)).toMatchObject({ reason: "superseded" });
      expect(await approve(latest!.id)).toMatchObject({ ok: true });
      expect(await restore(latest!.id, 0)).toBe(false);
      throw rollback;
    }).catch((error: unknown) => { if (error !== rollback) throw error; });
  } finally {
    vi.unstubAllEnvs();
    await pool.end();
  }
});

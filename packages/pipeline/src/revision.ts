import { desc, eq } from "drizzle-orm";
import { edlVersions, projects, type Db } from "@film/db";
import { EdlSchema, type EDL } from "@film/edl";
import { fittedAnswers, type IngestedAnswer, type SpeechRun } from "@film/editors";
import { AssetSelectionSchema, qcOf, type AssetRow } from "./model.js";
import { composeCut } from "./stages/compose.js";
import { loadAssets } from "./stages/context.js";

export function previewAnswers(rows: readonly AssetRow[]): IngestedAnswer[] {
  return rows.flatMap((row) => {
    if (row.kind !== "interview") return [];
    const selection = AssetSelectionSchema.safeParse(row.selection);
    if (!selection.success || !selection.data.words) return [];
    const qc = qcOf(row);
    return [{
      questionId: row.questionId ?? row.id, assetId: row.id,
      durationMs: qc.durationMs ?? 0, runs: qc.speechRuns ?? [],
      spoken: selection.data.spoken, words: selection.data.words,
    }];
  });
}

export function protectedSpeech(edl: EDL, assetId: string, passage: SpeechRun) {
  const keep = new Map<string, SpeechRun[]>([[assetId, [passage]]]);
  for (const s of edl.speechSegments) {
    const ranges = keep.get(s.assetId) ?? [];
    ranges.push({ startMs: s.sourceInMs, endMs: s.sourceOutMs });
    keep.set(s.assetId, ranges);
  }
  return keep;
}

// Use a passage index in the displayed version. Never accept arbitrary time
// ranges or a replacement edit document from the browser.
export const restorePassage = async (
  db: Db, projectId: string, versionId: string, questionId: string, index: number,
) => db.transaction(async (tx) => {
  const [project] = await tx.select().from(projects).where(eq(projects.id, projectId)).for("update");
  const [latest] = await tx.select().from(edlVersions).where(eq(edlVersions.projectId, projectId))
    .orderBy(desc(edlVersions.version)).limit(1);
  if (project?.status !== "awaiting_approval" || !latest || latest.id !== versionId) return false;
  const rows = await loadAssets(tx, projectId);
  const answers = previewAnswers(rows);
  const edl = EdlSchema.parse(latest.doc);
  const answer = fittedAnswers(edl, answers).find((f) => f.questionId === questionId);
  const passage = answer?.omitted[index];
  if (!answer || !Number.isSafeInteger(index) || !passage) return false;
  const keep = protectedSpeech(edl, answer.assetId, passage);
  const { doc } = composeCut(project, rows, keep);
  const remaining = fittedAnswers(doc, answers);
  if (remaining.some((f) => f.omitted.some((r) => keep.get(f.assetId)?.some(
    (k) => r.startMs < k.endMs && r.endMs > k.startMs,
  )))) return false;
  await tx.insert(edlVersions).values({ projectId, doc, author: "customer", version: latest.version + 1 });
  await tx.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId));
  return true;
});

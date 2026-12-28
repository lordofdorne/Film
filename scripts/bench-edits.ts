// node --import tsx scripts/bench-edits.ts
// Pure planning time only. No media, network, transcription or rendering.
import { planCoverage, type CoverageInput } from "../packages/editors/src/coverage.js";
import { shapeAnswer } from "../packages/editors/src/shaping.js";
import { talk } from "../packages/editors/test/talk.js";

function measure(label: string, iterations: number, plan: () => unknown): void {
  for (let i = 0; i < 5; i++) plan();
  const samples = Array.from({ length: 11 }, () => {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) plan();
    return (performance.now() - start) / iterations;
  });
  const median = samples.sort((a, b) => a - b)[5];
  console.log(label, median?.toFixed(3), "ms per answer (median)");
}

for (const count of [30, 150, 300]) {
  const { words } = talk(count);
  measure(`Fit ${count} sentences into 45 seconds`, count === 30 ? 100 : 5, () => shapeAnswer(words, 45_000));
}

// Several trims fall inside highlights, where the subject must stay visible.
const answer: CoverageInput = {
  durationMs: 45_000,
  joins: Array.from({ length: 8 }, (_, i) => ({ atMs: 5_000 * (i + 1), sentence: true })),
  sentenceEnds: [],
  inserts: Array.from({ length: 3 }, (_, i) => ({ id: String(i), durationMs: 4_000, minMs: 2_000 })),
  emphasis: [{ startMs: 3_000, endMs: 10_000 }, { startMs: 14_000, endMs: 20_000 }],
  ladder: { normal: [1, 1.08], tightest: 1.15, sideSlack: true },
  subjectFirstMs: 2_000,
  subjectLastMs: 2_000,
};
measure("Place three inserts across eight trims", 50, () => planCoverage(answer));

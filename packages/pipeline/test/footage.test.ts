import { expect, it } from "vitest";
import { audioRisk, scoreFrames } from "../src/media/footage.js";
import { bestStart } from "../../editors/src/footage.js";

it("prefers stable centre detail to abrupt changes or blank frames", () => {
  const frame = Uint8Array.from({ length: 64 * 48 }, (_, i) => i % 2 ? 80 : 160);
  const flip = frame.map((p) => 240 - p);
  const raw = Buffer.concat([frame, flip, frame, flip, frame, frame, frame, frame, frame, frame]);
  const scores = scoreFrames(raw);
  expect(scores[6]!).toBeGreaterThan(scores[1]!);
  expect(scores[6]!).toBeGreaterThan(scoreFrames(new Uint8Array(frame.length))[0]!);
  expect(bestStart(scores, 0, 1000, 0, 2500)).toBe(1300);
});

it("stays inside source partitions, keeping the authored timing for ties or missing samples", () => {
  expect(bestStart(undefined, 1500, 3000, 0, 6000)).toBe(1500);
  expect(bestStart(Array(24).fill(5), 1500, 3000, 0, 6000)).toBe(1500);
  const scores = Array.from({ length: 24 }, (_, i) => i < 12 ? 8 : 0);
  expect(bestStart(scores, 4000, 2000, 3000, 6000)).toBeGreaterThanOrEqual(3000);
  expect(bestStart(scores, 4000, 2000, 0, 3000)).toBe(1000);
});

it("flags missing, silent and quiet source audio without guessing from absent metadata", () => {
  expect(audioRisk("", false)).toBe("silent");
  expect(audioRisk('"input_i" : "-inf"', true)).toBe("silent");
  expect(audioRisk('"input_i" : "-43.2"', true)).toBe("quiet");
  expect(audioRisk('"input_i" : "-16.1"', true)).toBeUndefined();
  expect(audioRisk("", true)).toBeUndefined();
});

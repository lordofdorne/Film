import { describe, expect, it } from "vitest";

import { musicVolumeAt, type EnvelopeConfig } from "../src/audio/envelope.js";
import { frameVideo } from "../src/framing/photoFraming.js";

const config: EnvelopeConfig = {
  musicGainDb: -10,
  duckDb: -10,
  attackMs: 0,
  releaseMs: 0,
  fadeInMs: 1_000,
  fadeOutMs: 2_000,
  totalDurationMs: 60_000,
};

describe("the music window", () => {
  it("is silent before it opens and after it closes", () => {
    const windowed = { ...config, inMs: 10_000, outMs: 50_000 };
    expect(musicVolumeAt(5_000, [], windowed)).toBe(0);
    expect(musicVolumeAt(10_000, [], windowed)).toBe(0);
    expect(musicVolumeAt(50_000, [], windowed)).toBe(0);
    expect(musicVolumeAt(55_000, [], windowed)).toBe(0);
  });

  it("fades up from its start and is full once the fade is done", () => {
    const windowed = { ...config, inMs: 10_000, outMs: 50_000 };
    const half = musicVolumeAt(10_500, [], windowed);
    const full = musicVolumeAt(20_000, [], windowed);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(full);
    expect(full).toBeCloseTo(Math.pow(10, -10 / 20), 6);
  });

  it("fades out to end at its close", () => {
    const windowed = { ...config, inMs: 10_000, outMs: 50_000 };
    expect(musicVolumeAt(49_000, [], windowed)).toBeLessThan(musicVolumeAt(47_000, [], windowed));
    expect(musicVolumeAt(49_000, [], windowed)).toBeGreaterThan(0);
  });

  it("without a window, is exactly the old envelope", () => {
    for (const ms of [0, 500, 30_000, 59_000]) {
      expect(musicVolumeAt(ms, [], { ...config, inMs: 0, outMs: 60_000 })).toBe(musicVolumeAt(ms, [], config));
    }
  });
});

describe("a punched-in crop moved sideways", () => {
  const base = { sourceWidth: 1920, sourceHeight: 1080, outWidth: 1440, outHeight: 1080, scale: 1.15 };

  it("is centred with no offset", () => {
    const f = frameVideo(base);
    expect(f.x).toBeCloseTo((1440 - f.width) / 2, 6);
  });

  it("moves to each edge at -1 and 1 and never past it", () => {
    const left = frameVideo({ ...base, offsetX: -1 });
    const right = frameVideo({ ...base, offsetX: 1 });
    expect(left.x).toBeCloseTo(0, 6);
    expect(right.x).toBeCloseTo(1440 - right.width, 6);
    const beyond = frameVideo({ ...base, offsetX: 5 });
    expect(beyond.x).toBeCloseTo(right.x, 6);
  });
});

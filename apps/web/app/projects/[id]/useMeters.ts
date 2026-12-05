"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import type { TakeMeasures } from "@film/templates/take";

/**
 * The camera's sound and picture, measured in the browser while it is on.
 *
 * Two jobs from one set of meters. While a take is recorded it notices pauses
 * (so the next follow-up can appear) and collects what the review straight
 * after the take judges: how loud the voice was, whether it distorted, how
 * light the picture was and where the light came from, which way up the
 * phone was, and, where the browser can look, whether a face was in frame.
 * On the setup check the same meters drive a live sound bar and a light check.
 *
 * Cheap on purpose: one 2048-sample read of the microphone every 100 ms, one
 * 48×36 copy of the picture a second. Nothing leaves the browser, and nothing
 * here re-renders the screen ten times a second: the sound bar is moved
 * directly through `levelRef`, and state changes only when a verdict does.
 */

/** A pause long enough to ask the next thing. */
const PAUSE_MS = 2_500;

export type LightVerdict = "good" | "dark" | "backlit" | null;

export type LiveReading = {
  /** True while the speaker has been quiet for a moment. */
  readonly paused: boolean;
  readonly light: LightVerdict;
  /** Taller than wide; null until a frame has arrived. */
  readonly portrait: boolean | null;
};

type Collected = {
  rms: number[];
  clipped: number;
  luma: number[];
  edge: number[];
  portrait: boolean | null;
  faceSeen: number;
  faceLooked: number;
};

const fresh = (): Collected => ({ rms: [], clipped: 0, luma: [], edge: [], portrait: null, faceSeen: 0, faceLooked: 0 });

const mean = (xs: readonly number[]): number | undefined =>
  xs.length === 0 ? undefined : xs.reduce((a, b) => a + b, 0) / xs.length;

/** The loud end of the voice: quiet gaps between sentences do not drag it down. */
const loudEnd = (xs: readonly number[]): number | undefined => {
  if (xs.length === 0) return undefined;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.9)] ?? sorted[sorted.length - 1];
};

/** Chrome's face detection, where it exists; nothing elsewhere. */
type Detector = { detect: (source: CanvasImageSource) => Promise<readonly unknown[]> };
const faceDetector = (): Detector | null => {
  const ctor = (globalThis as { FaceDetector?: new (o: object) => Detector }).FaceDetector;
  if (ctor === undefined) return null;
  try {
    return new ctor({ fastMode: true, maxDetectedFaces: 1 });
  } catch {
    return null;
  }
};

const lightOf = (luma: number, edgeOverCentre: number): LightVerdict =>
  edgeOverCentre > 45 ? "backlit" : luma < 45 ? "dark" : "good";

export const useMeters = (
  stream: MediaStream | null,
  video: RefObject<HTMLVideoElement | null>,
  active: boolean,
) => {
  const [reading, setReading] = useState<LiveReading>({ paused: false, light: null, portrait: null });
  const collected = useRef<Collected>(fresh());
  /** Set to an element whose width the sound level drives, 0–100%. */
  const levelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!active || stream === null) return;
    const timers: ReturnType<typeof setInterval>[] = [];
    let context: AudioContext | null = null;

    // Sound.
    if (stream.getAudioTracks().length > 0 && typeof AudioContext !== "undefined") {
      context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      context.createMediaStreamSource(stream).connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      let speech = 0.03;
      let lastVoice = performance.now();
      let paused = false;
      timers.push(
        setInterval(() => {
          analyser.getFloatTimeDomainData(buffer);
          let sum = 0;
          let peak = 0;
          for (const x of buffer) {
            sum += x * x;
            peak = Math.max(peak, Math.abs(x));
          }
          const rms = Math.sqrt(sum / buffer.length);
          const c = collected.current;
          c.rms.push(rms);
          if (peak >= 0.99) c.clipped += 1;
          // Quiet relative to how this person speaks, with a floor for a hum.
          speech = Math.max(speech * 0.998, rms);
          const now = performance.now();
          if (rms > Math.max(0.012, speech * 0.3)) lastVoice = now;
          const nowPaused = now - lastVoice >= PAUSE_MS;
          if (nowPaused !== paused) {
            paused = nowPaused;
            setReading((r) => ({ ...r, paused: nowPaused }));
          }
          const bar = levelRef.current;
          // About −50 dBFS to full scale across the bar.
          if (bar !== null) bar.style.width = `${String(Math.round(Math.min(1, Math.max(0, (20 * Math.log10(rms + 1e-6) + 50) / 50)) * 100))}%`;
        }, 100),
      );
    }

    // Picture.
    const canvas = document.createElement("canvas");
    canvas.width = 48;
    canvas.height = 36;
    const draw = canvas.getContext("2d", { willReadFrequently: true });
    const detector = faceDetector();
    timers.push(
      setInterval(() => {
        const v = video.current;
        if (draw === null || v === null || v.videoWidth === 0) return;
        draw.drawImage(v, 0, 0, canvas.width, canvas.height);
        const { data } = draw.getImageData(0, 0, canvas.width, canvas.height);
        let all = 0;
        let centre = 0;
        let centreN = 0;
        for (let y = 0; y < canvas.height; y += 1) {
          for (let x = 0; x < canvas.width; x += 1) {
            const i = (y * canvas.width + x) * 4;
            const l = 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);
            all += l;
            // Where a face sits in an interview frame: the middle third,
            // upper two-thirds.
            if (x >= 16 && x < 32 && y >= 6 && y < 24) {
              centre += l;
              centreN += 1;
            }
          }
        }
        const n = canvas.width * canvas.height;
        const luma = all / n;
        const centreLuma = centre / centreN;
        const edgeLuma = (all - centre) / (n - centreN);
        const c = collected.current;
        c.luma.push(luma);
        c.edge.push(edgeLuma - centreLuma);
        const portrait = v.videoHeight > v.videoWidth;
        c.portrait = portrait;
        const light = lightOf(luma, edgeLuma - centreLuma);
        setReading((r) => (r.light === light && r.portrait === portrait ? r : { ...r, light, portrait }));
        if (detector !== null) {
          detector
            .detect(v)
            .then((faces) => {
              c.faceLooked += 1;
              if (faces.length > 0) c.faceSeen += 1;
            })
            .catch(() => undefined);
        }
      }, 1_000),
    );

    return () => {
      for (const t of timers) clearInterval(t);
      void context?.close().catch(() => undefined);
      setReading((r) => ({ ...r, paused: false }));
    };
  }, [active, stream, video]);

  /** Start collecting afresh: a new take. */
  const reset = useCallback(() => {
    collected.current = fresh();
  }, []);

  /** Everything collected since `reset`, for the review. */
  const measures = useCallback((seconds: number): TakeMeasures => {
    const c = collected.current;
    const loudRms = loudEnd(c.rms);
    const meanLuma = mean(c.luma);
    const edgeOverCentre = mean(c.edge);
    return {
      seconds,
      ...(loudRms === undefined ? {} : { loudRms, clippedShare: c.clipped / c.rms.length }),
      ...(meanLuma === undefined ? {} : { meanLuma }),
      ...(edgeOverCentre === undefined ? {} : { edgeOverCentre }),
      ...(c.portrait === null ? {} : { portrait: c.portrait }),
      ...(c.faceLooked < 2 ? {} : { faceShare: c.faceSeen / c.faceLooked }),
    };
  }, []);

  return { reading, levelRef, reset, measures };
};

import { expect, it, vi } from "vitest";
import { observePlayback } from "../../../apps/web/app/projects/[id]/playbackProfile.js";

it("measures startup and buffering around cuts without counting paused time", () => {
  vi.useFakeTimers({ toFake: ["performance", "setInterval", "clearInterval"] });
  try {
    const listeners = new Map<string, () => void>();
    const player = {
      getCurrentFrame: () => 89,
      addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
    };
    let summary = "";
    const stop = observePlayback(player as unknown as Parameters<typeof observePlayback>[0],
      30, [0, 3000], (s) => { summary = s; });
    listeners.get("play")!();
    vi.advanceTimersByTime(120);
    listeners.get("frameupdate")!();
    expect(summary).toContain("First advance 120 ms");
    listeners.get("waiting")!();
    listeners.get("waiting")!();
    vi.advanceTimersByTime(500);
    expect(summary).toContain("Buffering 500 ms");
    vi.advanceTimersByTime(100);
    listeners.get("pause")!();
    vi.advanceTimersByTime(9000);
    listeners.get("resume")!();
    expect(summary).toContain("Buffering 600 ms across 1 wait (1 near cuts)");
    stop();
    expect(listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

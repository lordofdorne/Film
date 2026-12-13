import type { PlayerRef } from "@remotion/player";

// Opt-in local diagnostics only. Never include asset URLs, identifiers or text.
export function observePlayback(
  player: PlayerRef, fps: number, cuts: number[], publish: (summary: string) => void,
) {
  let started: number | undefined;
  let first: number | undefined;
  let waiting: number | undefined;
  let playing = false;
  let buffered = 0;
  let count = 0;
  let nearCut = 0;
  let worst = 0;
  let worstAt = 0;
  let waitAt = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const report = () => publish([
    `First advance ${first === undefined ? "—" : Math.round(first) + " ms"}`,
    `Buffering ${Math.round(buffered + (waiting === undefined ? 0 : performance.now() - waiting))} ms across ${count} ${count === 1 ? "wait" : "waits"} (${nearCut} near cuts)`,
    ...(worst > 0 ? [`Longest ${Math.round(worst)} ms at ${(worstAt / 1000).toFixed(1)} s`] : []),
    ...(waiting === undefined ? [] : ["Waiting for media…"]),
  ].join(" · "));
  function play() {
    playing = true;
    if (first === undefined) started = performance.now();
  }
  function advance() {
    if (started === undefined || first !== undefined || !playing) return;
    first = performance.now() - started;
    report();
  }
  function wait() {
    if (!playing || waiting !== undefined) return;
    waitAt = player.getCurrentFrame() * 1000 / fps;
    waiting = performance.now();
    count++;
    if (cuts.some((ms) => ms > 0 && Math.abs(ms - waitAt) <= 500)) nearCut++;
    timer = setInterval(report, 500);
    report();
  }
  function resume() {
    if (waiting === undefined) return;
    const elapsed = performance.now() - waiting;
    waiting = undefined;
    clearInterval(timer);
    buffered += elapsed;
    if (elapsed > worst) {
      worst = elapsed;
      worstAt = waitAt;
    }
    report();
  }
  function stop() {
    resume();
    playing = false;
  }
  const handlers = { play, pause: stop, ended: stop, error: stop, waiting: wait, resume, frameupdate: advance };
  const events = Object.keys(handlers) as (keyof typeof handlers)[];
  for (const event of events) player.addEventListener(event, handlers[event]);
  report();
  return () => {
    clearInterval(timer);
    for (const event of events) player.removeEventListener(event, handlers[event]);
  };
}

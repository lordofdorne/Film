/**
 * Recording and uploading, tested without anybody filming.
 *
 *   pnpm site:test      # in another terminal
 *   pnpm camera:test    # under a minute
 *
 * The installed Chrome, with its own pretend camera and microphone, walks the
 * screens a person films on. Everything here was once broken in a way only a
 * person filming found: the take that would not play back until the page was
 * left, the name typed into the wrong question's box, and every take over
 * 10 MB stored cut off. A second, phone-shaped browser with a camera on each
 * side checks switching between them.
 *
 * It makes one film and deletes it. What it cannot tell: how a real phone's
 * camera, microphone or Safari behaves.
 */
import { mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { createDb } from "@film/db";
import { deleteFilm } from "@film/pipeline/capture";
import { storeFromEnv } from "@film/storage";
import { chromium, type Page } from "playwright-core";

const BASE = process.env["CAMERA_BASE_URL"] ?? "http://localhost:3400";
const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** Bigger than the 10 MB that uploads were once cut to. */
const LONG_TAKE = join(ROOT, "clips/standard/greatest_lesson.mov");

let failed = 0;
const check = (what: string, ok: boolean, saw = ""): void => {
  if (!ok) failed += 1;
  process.stdout.write(`${ok ? "ok  " : "FAIL"}  ${what}${ok || saw === "" ? "" : ` — ${saw}`}\n`);
};

/** The next upload: what the browser sent, and the size of the file that was stored. */
const nextUpload = async (page: Page): Promise<{ sent: number; stored: number }> => {
  const response = await page.waitForResponse((r) => r.url().includes("/api/upload"), { timeout: 60_000 });
  const headers = await response.request().allHeaders();
  const key = new URL(response.url()).searchParams.get("key") ?? "";
  const stored = await storeFromEnv().head(key);
  return { sent: Number(headers["content-length"] ?? 0), stored: stored?.byteSize ?? 0 };
};

/**
 * Makes this browser look like a phone: a camera on each side, each saying
 * which it is. `window.phone` keeps what was asked of it, and can be told to
 * refuse a side. It runs in the page, so no functions inside object literals:
 * tsx wraps those in a helper the page does not have.
 */
const twoCameras = (): void => {
  const phone = { opened: [] as string[], refuse: "", starts: [] as (number | null)[] };
  Object.assign(window, { phone });
  const media = navigator.mediaDevices;
  const open = media.getUserMedia.bind(media);
  media.getUserMedia = async (wanted) => {
    const video = wanted?.video;
    const facing = typeof video === "object" ? (video.facingMode as { ideal?: string } | undefined)?.ideal ?? "user" : "user";
    if (facing === phone.refuse) throw new DOMException("in use", "NotReadableError");
    const stream = await open({ ...wanted, video: true });
    phone.opened.push(facing);
    for (const track of stream.getVideoTracks()) {
      const settings = track.getSettings.bind(track);
      track.getSettings = () => ({ ...settings(), facingMode: facing });
    }
    return stream;
  };
  media.enumerateDevices = () =>
    Promise.resolve([{ kind: "videoinput" }, { kind: "videoinput" }] as MediaDeviceInfo[]);
  const start = MediaRecorder.prototype.start;
  MediaRecorder.prototype.start = function (timeslice?: number) {
    phone.starts.push(timeslice ?? null);
    if (timeslice === undefined) start.call(this);
    else start.call(this, timeslice);
  };
};
type Phone = { opened: string[]; refuse: string; starts: (number | null)[] };

const main = async (): Promise<void> => {
  process.env["R2_ACCOUNT_ID"] = "";
  const long = (await stat(LONG_TAKE)).size;
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
  });
  let projectId: string | undefined;
  let page: Page | undefined;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ["camera", "microphone"] });
    page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto(new URL("/make", BASE).toString());
    await page.getByRole("button", { name: /start this film/i }).first().click();
    await page.waitForURL(/\/projects\/[0-9a-f-]+\//);
    projectId = /projects\/([0-9a-f-]+)/.exec(page.url())?.[1];
    const step = (id: string): string => `${BASE}/projects/${String(projectId)}/step/${id}`;

    await page.goto(step("subjectName"));
    await page.locator("main input").first().fill("Ada Lovelace");
    await page.getByRole("button", { name: /continue/i }).click();
    await page.waitForURL(/displayName/);
    const box = page.locator("main input").first();
    check("the next question's box is empty, the name its hint",
      (await box.inputValue()) === "" && (await box.getAttribute("placeholder")) === "Ada Lovelace");

    await page.goto(step("longevity"));
    await page.getByRole("button", { name: /turn on the camera/i }).click();
    await page.getByRole("button", { name: /^record/i }).waitFor();
    await page.waitForTimeout(500);
    const oneWebcam = await page.locator(".vf__flip").count();
    await page.getByRole("button", { name: /^record/i }).click();
    await page.waitForTimeout(6_000);
    const recorded = nextUpload(page);
    await page.getByRole("button", { name: /stop recording/i }).click();
    const take = page.locator('section[aria-label="Camera"] video[controls]');
    await take.waitFor();
    const played = await take.evaluate(async (video: HTMLVideoElement) => {
      video.muted = true;
      await Promise.race([video.play().catch(() => undefined), new Promise((r) => setTimeout(r, 3_000))]);
      await new Promise((r) => setTimeout(r, 1_500));
      return { seconds: video.currentTime, live: video.srcObject !== null, wide: video.videoWidth };
    });
    check("a take plays back where it was recorded", played.seconds > 0.5 && !played.live && played.wide > 0, JSON.stringify(played));
    const small = await recorded;
    check("and is stored whole", small.stored > 0 && small.stored === small.sent, JSON.stringify(small));

    check("one webcam gets no switch-camera button", oneWebcam === 0, String(oneWebcam));

    const handset = await browser.newContext({
      viewport: { width: 360, height: 780 },
      permissions: ["camera", "microphone"],
      storageState: await context.storageState(),
    });
    await handset.addInitScript(twoCameras);
    const desk = page;
    page = await handset.newPage();
    page.setDefaultTimeout(15_000);
    const phone = (): Promise<Phone> => (page as Page).evaluate(() => (window as unknown as { phone: Phone }).phone);
    const live = page.locator('section[aria-label="Camera"] video:not([controls])');
    const showing = (): Promise<string> =>
      live.evaluate((video: HTMLVideoElement) => {
        const track = (video.srcObject as MediaStream | null)?.getVideoTracks()[0];
        return track?.readyState === "live" ? String(track.getSettings().facingMode) : "nothing live";
      });
    const toBack = page.getByRole("button", { name: "Use the back camera" });
    const toFront = page.getByRole("button", { name: "Use the front camera" });

    await page.goto(step("advice_for_young_people"));
    await page.getByRole("button", { name: /turn on the camera/i }).click();
    await toBack.waitFor();
    await mkdir(join(ROOT, "out"), { recursive: true });
    await page.screenshot({ path: join(ROOT, "out/camera-switch.png") });
    const button = await toBack.boundingBox();
    const badge = await page.locator(".vf__badge").boundingBox();
    check("the button and the length badge do not overlap on a narrow phone",
      button !== null && badge !== null && badge.x + badge.width <= button.x, JSON.stringify({ button, badge }));
    check("a phone starts on the front camera", (await showing()) === "user", await showing());
    await toBack.dblclick();
    await toFront.waitFor();
    await page.waitForTimeout(1_000);
    check("a double tap switches once, to the back, and the picture follows",
      (await showing()) === "environment" && (await phone()).opened.join() === "user,environment",
      `${await showing()} after ${(await phone()).opened.join()}`);
    await page.evaluate(() => { (window as unknown as { phone: Phone }).phone.refuse = "user"; });
    await toFront.click();
    await page.getByText("The other camera would not open.").waitFor();
    check("a camera that will not open leaves the first one on", (await showing()) === "environment", await showing());

    await page.getByRole("button", { name: /^record/i }).click();
    check("no switching while it records", (await toFront.count()) === 0);
    await page.waitForTimeout(3_000);
    const handsetUpload = nextUpload(page);
    await page.getByRole("button", { name: /stop recording/i }).click();
    await handsetUpload;
    const { starts } = await phone();
    const mp4 = await page.evaluate(() => MediaRecorder.isTypeSupported("video/mp4"));
    check("an MP4 take is recorded in one piece", mp4 && starts.length === 1 && starts[0] === null, JSON.stringify({ mp4, starts }));

    await page.goto(step("meaning_of_group"));
    await toFront.waitFor();
    check("the next question keeps the back camera", (await showing()) === "environment", await showing());
    await handset.close();
    page = desk;

    await page.goto(step("greatest_lesson"));
    const uploaded = nextUpload(page);
    await page.locator('input[type="file"]').first().setInputFiles(LONG_TAKE);
    const big = await uploaded;
    check(`a ${String(Math.round(long / 1e6))} MB take is stored whole`, big.stored === long, `${String(big.stored)} of ${String(long)} bytes`);
    await page.getByText("that is saved").waitFor();
    check("and the page says it is saved", true);
  } catch (error) {
    // Where it stuck is most of the answer.
    await mkdir(join(ROOT, "out"), { recursive: true });
    await page?.screenshot({ path: join(ROOT, "out/camera-test.png") }).catch(() => undefined);
    process.stderr.write(`stuck at ${page?.url() ?? "the start"} — see out/camera-test.png\n`);
    throw error;
  } finally {
    await browser.close();
    if (projectId !== undefined) {
      const { db, pool } = createDb("worker");
      await deleteFilm({ db, store: storeFromEnv() }, projectId);
      await pool.end();
    }
  }
  if (failed > 0) process.exit(1);
};

main().catch((error: unknown) => {
  process.stderr.write(`\n${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});

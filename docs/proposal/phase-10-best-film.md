# Phase 10 — The best film possible

**Status: approved 2026-12-01. Blocks 0–2 merged (#44, #45, #46); block 3 in review (#47); block 4 on `block4/coverage`.**

## What was asked

> The website feels super sluggish … idk how smooth the film is and how good
> my editing logic is. … Users will be interviewed to make the preset films.
> We need to hold their hands to ensure they get the best video possible.
> Email, clean-up, payment and music come later — as of now we just need the
> best film possible.

The worker bug from the earlier audit is fixed separately (branch
`fix/worker-concurrency`): stages now really run at their configured
concurrency — four 2-second jobs finish in 2 s, not 8.

Everything below was measured on this machine on 2026-12-01. The film
evidence comes from the most recent real browser-made film (render v6,
October), downloaded from R2 and analysed frame by frame. No words or images
from it appear here: the repo is public.

---

## 1. Sluggishness — it is the dev server, not the architecture

The same wizard walk, timed by `pnpm perf` (median, phone width, signed in):

| Tap | `pnpm web` (dev) | Production build |
|---|---|---|
| Start this film → chapter intro | 2,028 ms | **82 ms** |
| Begin → first step | 1,414 ms | **45 ms** |
| Continue → next step | 248 ms | **44 ms** |
| Skip / Back | 48–82 ms | **28 ms** |
| All steps → overview | 2,867 ms | **327 ms** |
| Overview → home | 368 ms | **332 ms** |

Production pages ship 120–131 kB of JS. Every tap gives feedback within
10–50 ms on both. The architecture is not the problem: the dev server compiles
each page the first time it is visited, and it never prefetches. If you judge
the product through `pnpm web`, you see the dev server's speed, not the
product's.

**What to do**
- Try the product on a production build: `pnpm site` on :3300, or better, a
  hosted staging deploy you can open on your phone.
- Try Turbopack for `pnpm web`. It was blocked in October by the repo's `.js`
  import spelling. Worth one more attempt with `turbopack.resolveExtensions`;
  if it works, the dev server gets several times faster too.
  **Done (Block 7):** `resolveExtensions` cannot map `.js` onto `.ts`, so the
  web app's own relative imports dropped the extension (it is only ever run by
  Next; the packages keep theirs). Measured cold on 2026-12-04, first-visit
  compiles over the `pnpm perf` walk:

  | Page | webpack | Turbopack |
  |---|---|---|
  | middleware | 584 ms | 202 ms |
  | /make | 3.9 s | 1.97 s |
  | chapter intro | 874 ms | 378 ms |
  | step | 365 ms | 302 ms |
  | overview | 1,114 ms | 944 ms |
  | home | 354 ms | 264 ms |

  Warm, the two are the same: ~15 ms to feedback, 65–415 ms to the next
  heading. Production builds stay on webpack.
- Not yet measured: a real phone over Wi-Fi, covering camera start, the first
  take and upload. The next round of speed work comes from that measurement,
  not from guessing.

---

## 2. Is the film smooth? Not quite — one real bug

**Photo pans and zooms judder.** During a photo move the picture changes on
only one frame in every two or three; the frames in between repeat exactly.
On screen that reads as a stepped, juddering Ken Burns move.

The cause is `frameStyle` in `packages/render/src/framing/photoFraming.ts`.
It animates with CSS `left/top/width/height`, and Chrome snaps those to whole
pixels. A slow move of a third of a pixel per frame therefore moves one pixel
every third frame. The fix is to keep a fixed base size and animate with
`transform: translate3d(...) scale(...)`, which the compositor draws at
sub-pixel positions. The framing maths does not change, only how it is
applied.

Everything else checked out:
- Interview footage plays without dropped frames.
- Loudness is −14.5 LUFS, on target, with a sensible 7.3 LU range.
- Crossfades are clean.

---

## 3. Is the edit good? The engine is sound; four editorial choices hurt

The engine is solid: the validator, deterministic compose, adaptive length and
answer shaping are all sound. The weak spots are choices about what goes on
screen:

*Rewritten 2026-12-01 after breaking down the reference film the template was
modelled on — see [docs/reference/life-advice-reference.md](../reference/life-advice-reference.md).
Black cards are the format's signature and stay. The repeated title and the
black ending are the reference's ending too, so they stay. What follows is
measured against the reference, not against taste.*

Ordered by how much each closes the gap:

1. **Open on something true.** The reference opens behind the scenes: the
   person settling in, with **real sound**, captioned. Ours opens on the first
   breath of the lesson answer, which is almost always the question being
   restated, cut off mid-sentence.
   - The opening-context clip should keep its sound and carry captions. Today
     it is picture-only.
   - Capture asks for it explicitly: "start recording before you ask anything:
     them sitting down, getting comfortable".
   - If no candid clip has usable sound, fall back to the strongest complete
     sentence of the lesson answer, never its first breath.
2. **Text steps onto black, then carries over picture.** The opening line and
   the main title both start on black and stay up as the picture arrives.
   Inside the body, black is rationed: about two full question cards. The
   rest go over picture, or dip the picture nearly to black, especially when
   the person starts the answer themselves. Today all seven of ours are full
   black.
3. **Emphasis: give the edit a voice.** The reference lifts 3–4 lines out, in
   three treatments: on black, stacked in a side bar, and a full-width caps
   bar. We have the engine for two and use none. The renderer needs the two
   missing treatments. Choosing *which* line is the `select` decision below;
   the no-model fallback is the shortest complete sentence that ends an
   answer.
4. **Captions on key lines only, as spaced words.** The reference captions
   about one line per answer. Ours caption every word, so no line stands out.
5. **Hide every trim with a framing change.** The reference cuts wide ↔
   medium every ~3 s, so no jump cut is ever visible. With one camera, each
   internal trim and every ~4–6 s should switch punch-in (1.0 ↔ 1.1 ↔ 1.2).
   Our holds run 8–12 s on one framing.
6. **Hear the question.** The interviewer's voice asking, and the laughter,
   make it a conversation. The engine has `live-interviewer` mode; capture
   should record the ask in the same take, and compose should use it.
7. **One identity take, with a photo inside it.** Name, age, birth year and a
   nickname in one breath, with the earliest photo entering as an inset print
   that expands. Ours is three 3–4 s takes hard-cut together. That is a
   template change, so it ships as life-advice@2.
8. **B-roll about the answer, 2–6 s, never a flash.** Match a clip to the
   answer it sits under: family clips under the family answer. Set a floor of
   2.5 s, and skip a clip rather than flash it.
9. **The keepsake pays something off.** In the reference the keepsake is
   shown, then a group photo, then a graphic callback. The template has the
   slot already. Its coaching should ask for the object *and someone handing
   it to them on camera*.
10. **Length comes from the answers.** The reference keeps 15–45 s of each
    answer and runs 3:46. Ours keeps everything and still runs 2:12, because
    the answers were 4–20 s. This is capture's job (§4).

**A decision only you can make:** the `select` stage exists in the design but
not in the code. It is the place where a language model would pick the
strongest line for the cold open and the best excerpt of each long answer.
Only transcript *text* would leave the machine; audio stays local, as with
whisper. It is the biggest single lever on how good a film feels, and it costs
a few cents per film. Without it, item 1 is solved with rules: the first full
sentence after the restatement.

---

## 4. Hand-holding — the film is thin because capture asks and never checks

In that real film every answer was 4–20 s long. The coaching asks for 30–120 s
on the big questions. The clips were 1–2 s against an ask of ~10 s. **Ingest
raised zero warnings**, because the only check it runs is resolution. The
result was a 2:12 film on a page that promises "a 4-minute film". The coaching
copy is good interviewer advice. What is missing is the product noticing when
a take falls short and helping in the moment.

Proposed, in order of value:

1. **Follow-up prompts during the take.** Each question in the template gets
   2–3 `followUps` ("Can you give me an example?", "Who taught you that?").
   When the speaker pauses, or the take is still short of `goodFrom`, the next
   one appears on the interviewer's screen. This turns 15 s answers into 60 s
   answers without the interviewer needing any skill.
2. **A review straight after each take**, run in the browser in under a
   second, with no wait for the worker:
   - too short against `goodFrom`
   - too quiet, or clipping
   - too dark, or backlit
   - no face in frame
   - phone held upright

   Each problem gets one sentence and two buttons: *Add to it* or *Keep it*.
   Kind, never marking homework.
3. **A two-minute setup check before the first question.** It shows the live
   camera with:
   - a framing outline for eye level and headroom
   - a light check
   - a sound meter, plus one test sentence played back
   - "earbuds out, same seat for every question"

   The outline stays on every later take, so framing matches across the film.
4. **Clips that are long enough.** A countdown while filming ("keep going… 6,
   5…"), with Keep disabled until the template's minimum.
5. **Honest length.** Show the predicted film length from what has actually
   been recorded, and stop promising a fixed "4-minute film".

6. **Coach the reference's look.** The setup check also teaches how the
   reference was shot:
   - lamps on
   - the phone propped or on a tripod, never handheld
   - wide enough to see the chair and the room
   - the subject looking at the interviewer, just beside the lens, not into
     it
   - the interviewer asking out loud: their voice is part of the film
7. **A candid start and a keepsake moment.** Two new asks:
   - "Start recording before the first question": they settle in, with
     sound.
   - "Have someone hand them the keepsake on camera."

All of the copy for this lives in `@film/templates`, as the invariant
requires, so every preset film brings its own follow-ups.

---

## 5. Found on the way

- **`models/` was empty.** `WHISPER_MODEL=models/ggml-small.en.bin` pointed
  at nothing, so every film recorded would have failed at transcribe.
  **Re-downloaded 2026-12-01** (small.en, 488 MB, from the whisper.cpp
  repository on Hugging Face).
- Two test films from 2026-10-24 sit in `processing` with no stage executions,
  only because no worker has run since. They are harmless.

---

## Proposed order

*Revised 2026-12-01 against the full specification in
[docs/reference/life-advice-reference.md](../reference/life-advice-reference.md).
Its §11 is the engine gap list; every block below closes named rows of it. The
workflow in [docs/reference/README.md](../reference/README.md) is how each
block is checked: run `scripts/reference/analyze.sh` on our render and compare
it against the spec's numbers.*

| Block | What | Spec | Size |
|---|---|---|---|
| 0 | *(merged #44)* **Conformance harness:** analyse our own render and print it against the reference's numbers (runtime, shot lengths, black, highlights, captions, b-roll, levels, grade, fps) | README §7 | small |
| 1 | *(merged #45)* **Picture:** sub-pixel photo motion, the grade (lifted blacks, soft whites, amber, vignette), photo flicker-in, glow vignette, punch-in cut. *(24 fps dropped 2026-12-01: phone footage is 30, and 30→24 adds a stutter; see spec §4.)* | §4, §6 | medium |
| 2 | *(merged #46)* **Text system:** the spread-word layout; title with a delayed last word; text that carries from black over a fade-up; question card on black, over picture and as a dip; captions on key lines; "hard cut into black, fade up out of it" | §5, §6 | medium |
| 3 | *(merged #47)* **Highlights:** build in time with speech, one word on black, side bar (words or letters), caps band with widening tracking. The engine draws them from `highlights` on a speech segment; the editor starts placing them in Blocks 4–5 | §5 | medium |
| 4 | *(merged #48)* **One-phone coverage and sound:** trims placed under cover (b-roll, photo, highlight) first, then a framing change (≈1.15× at 1080p), jump cuts only on sentence boundaries; the tightest framing kept for highlights; candid open and keepsake with their own sound; the ask heard when someone asks, on screen when they film alone; bed ~10 dB under, in at the title, out with the dedication | §7, §12 | medium |
| 5 | *(merged #49)* **The editor:** rules 1–12, end sequence included (callback, lingering last word, bonus ask over black, the black pause before the dedication). life-advice@2 as a draft template with its own editor; highlights and key lines chosen by rules | §8 | medium |
| 5b | *(merged #50)* **`select` with Claude Haiku 5.5:** chooses the highlight and key caption lines from the transcript, once per take right after transcription, stored with the words; the editor places the quotes and the Block 5 rules fill in wherever a pick is missing or does not fit | §9 | small |
| 6 | *(merged #51)* **life-advice@2 capture:** the asks in §10, follow-ups, the instant post-take review, a setup check that teaches the look, clip countdown, honest length. life-advice@2 is no longer a draft: the chooser offers it | §10 | medium |
| 7 | Speed: Turbopack attempt, staging deploy, real-phone measurement. *(Turbopack built: PR on block7/speed. `pnpm web` runs on it; first visits compile in about half the time, 4.3 s against 8.8 s over the wizard walk; warm taps unchanged at ~15 ms feedback. Staging and the phone measurement wait on a hosting decision.)* | — | small → medium |
| 8 | *(merged #55)* **The first real films:** uploads over 10 MB no longer cut off, takes play back straight after recording, the early photo cuts in without a flash; `pnpm film:test` and `pnpm camera:test` reuse saved clips so nobody has to film to test (see [testing-a-film.md](../testing-a-film.md)) | §10 | medium |
| 9 | *(merged #56)* **Words worth reading:** captions and highlights are whole clauses, never a piece of one; the bonus question is worded without a name and held long enough to read; a sentence that points back ("When you learn that…") is only kept with the one it points at; a take whisper writes with no punctuation is asked for again with a written-out example | §5, §8 | small |
| 10 | **Phone recording:** switch between the front and back camera while framing, remembered for the next question; MP4 takes recorded in one piece so an iPhone does not play them back black. `pnpm camera:test` checks both with a pretend two-camera phone; the black playback itself still needs one take on a real iPhone | §10 | small |

Each block ends with a render measured by the harness, set beside v6 and
beside the reference.

**Decisions for the owner before Block 5:**
1. ~~How many questions?~~ **Decided 2026-12-01: four**, the reference's
   shape. life-advice@2 is one identity take, four questions (secret to a long
   life, greatest lesson, advice for young people, what the family means) and
   the bonus. `love_lesson` and `closing_message` are not carried over.
2. ~~`select`~~ **Decided 2026-12-01: details first, a cheap model for the
   rest.** Every text that comes from who the person *is* (the opening line,
   both titles, the name and age captions, the dedication) is filled from
   what the customer types, never guessed. Only the lines that come from what
   they *said* are chosen by Claude Haiku 5.5 (`claude-haiku-5-5`) from the
   transcript: the 4–6 highlights with a treatment each, and the key caption
   line of each answer. That costs about a tenth of a cent per film. Rules are
   the fallback whenever the model is unavailable, so the offline path still
   makes a film. Only transcript text is sent, never audio.

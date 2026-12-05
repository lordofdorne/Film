# Life Advice — the reference film, specified

**Source:** "102 Year Old Gives Life Advice", YouTube, uploaded 2026-07-19 —
https://www.youtube.com/watch?v=DAMSRf7ZpoQ (3:46).
**Analysed:** 2026-12-01 with `scripts/reference/` (see [README](README.md)).
Hard cuts and black stretches are frame-accurate; text timings are measured
from pixel brightness; every text treatment was read by eye at 6 fps; loudness
is EBU R128 against whisper word timings.

This document is a **specification**, not a review. Its purpose: anyone
building `life-advice` must be able to reproduce this film's grammar from it,
for a different person, without watching the original. It holds structure and
measurements only. The repo is public, so it contains no transcript, no
frames, and nothing the subject said.

**How sure each line is.** Unmarked = measured. *(by eye)* = read from frames,
reliable to about ±2 frames. *(inferred)* = a reasonable reading that frames
cannot prove; check by ear before building on it.

---

## 1. The film in one paragraph

A 3:46 portrait of one person, in four questions. It opens behind the scenes,
with real sound. Its titles are small, thin, widely spaced white words that
**appear on black and stay as the picture fades up** under them. Each answer
plays long (20–50 s) on two locked-off wide angles that alternate every few
seconds. A closer angle is kept almost entirely for the **five highlight
moments**, each lifting one of the subject's lines out in its own treatment.
B-roll is the subject's own family at a real event, 2–4 s a shot, always
under her voice. A soft music bed sits ~10 dB under the voice and never
swells. It ends with a sequence: a keepsake handed over on camera, the group
photo, a callback graphic, the title again, "plus a bonus question", a funny
last word, a long black pause, then the dedication.

---

## 2. Runtime budget

| Beat | In | Out | Length | Share |
|---|---|---|---|---|
| Opening line + candid open | 0:00.0 | 0:08.9 | 8.9 s | 4% |
| Main title (on black, then over picture) | 0:08.9 | 0:17.3 | 8.4 s | 4% |
| Identity (one take) + early photo | 0:17.3 | 0:33.2 | 15.9 s | 7% |
| Q1: secret to a long life (ask + answer) | 0:33.2 | 0:56.1 | 22.9 s | 10% |
| Q2: greatest lesson (card + ask + answer) | 0:56.1 | 1:20.5 | 24.4 s | 11% |
| Q3: advice for young people (she raises it herself) | 1:20.5 | 1:51.1 | 30.6 s | 14% |
| Q4: what the family means (dip + long ask + answer) | 1:51.1 | 2:51.9 | 60.8 s | 27% |
| Keepsake handed over + group photo | 2:51.9 | 3:12.4 | 20.5 s | 9% |
| Callback graphic, end title, bonus card (all black) | 3:12.4 | 3:30.9 | 18.5 s | 8% |
| Bonus answer | 3:30.9 | 3:35.8 | 4.9 s | 2% |
| Black pause + dedication + black | 3:35.8 | 3:46.3 | 10.5 s | 5% |

**Four questions, not ten.** Identity, four main questions and a bonus. The
longest answer (family) gets over a quarter of the film, and the keepsake pays
it off. Asked questions run 20–60 s each. Nothing is rushed.

---

## 3. Shot list

60 shots: median 3.2 s, mean 3.8 s. Angles: **A** = wide from the front (door
and window behind, full body, candle in the foreground); **B** = wide from
the left (fireplace in frame); **M** = medium, waist up, subject on the left
third; **BR** = b-roll; **PH** = photograph.

| # | In | Out | Shot | Text on screen | Sound |
|---|---|---|---|---|---|
| 0 | 0.00 | 5.58 | black → A, candid (being seated) | opening line, from 0.25 | natural sound, banter |
| 1 | 5.58 | 7.29 | A, candid | caption | her line |
| 2 | 7.29 | 8.92 | B, candid | — | — |
| 3 | 8.92 | 17.29 | **black** → fade-up to A | main title | music in *(inferred)*; one candid line, captioned |
| 4 | 17.29 | 23.46 | A | name captions | identity, one take |
| 5 | 23.46 | 29.00 | A, tighter | age caption | — |
| 6–8 | 29.00 | 29.75 | A, **photo flickers in** (3 one-frame hits) | — | — |
| 9–11 | 29.75 | 33.17 | PH full-frame, then a punch-in cut at 31.5 | — | — |
| 12 | 33.17 | 35.88 | BR: laughing close-up from another day | Q1 over picture | **interviewer asks** |
| 13 | 35.88 | 38.88 | A | — | answer |
| 14 | 38.88 | 42.04 | B | — | — |
| 15 | 42.04 | 44.08 | **black** | highlight: words build in time with her voice | her voice continues |
| 16 | 44.08 | 44.96 | B | — | — |
| 17 | 44.96 | 48.08 | **M** | highlight: white side bar, words stacked | — |
| 18 | 48.08 | 53.21 | B | — | — |
| 19 | 53.21 | 56.08 | A | — | — |
| 20 | 56.08 | 64.58 | **black** → fade-up to A | Q2 card, carries over picture | interviewer asks |
| 21 | 64.58 | 69.00 | B | caption | answer |
| 22 | 69.00 | 72.33 | BR: her at the family party | — | voice continues |
| 23 | 72.33 | 75.92 | BR: flowers | — | — |
| 24 | 75.92 | 77.83 | B | — | — |
| 25 | 77.83 | 80.50 | **M** | highlight: side bar, letters stacked, word by word | — |
| 26 | 80.50 | 84.71 | A | Q3 over picture (she raises it herself) | no interviewer |
| 27–28 | 84.71 | 91.46 | A, B | — | answer |
| 29 | 91.46 | 93.83 | BR: a child in the pool | — | — |
| 30–31 | 93.83 | 104.54 | A, B | caption | — |
| 32 | 104.54 | 107.33 | BR: her with family | — | — |
| 33–34 | 107.33 | 111.08 | B, B | caption | — |
| 35 | 111.08 | 119.25 | **dip** → A | Q4 card over darkened picture | long ask with banter, kept |
| 36 | 119.25 | 124.21 | **M** | highlight: full-width white band, caps | laughter kept |
| 37 | 124.21 | 129.25 | A | — | answer |
| 38–41 | 129.25 | 139.83 | BR ×3 with A between | caption on one | — |
| 42–43 | 139.83 | 145.12 | B, A | — | — |
| 44 | 145.12 | 145.96 | **black** | highlight: one word | voice continues |
| 45–51 | 145.96 | 168.50 | A / BR alternating (3 BR) | captions | — |
| 52 | 168.50 | 171.92 | **M**, laughing | — | laughter |
| 53–54 | 171.92 | 184.54 | B, candid: relative brings the keepsake | caption | natural sound |
| 55 | 184.54 | 188.08 | close: keepsake held up | — | — |
| 56 | 188.08 | 192.38 | PH: whole family group photo, slow push | — | cheering |
| 57 | 192.38 | 210.88 | **black** | callback graphic → end title → bonus card | music; bonus ask over black |
| 58–59 | 210.88 | 215.79 | M / A | caption | bonus answer, laughter |
| 60 | 215.79 | 226.25 | **black** | dedication at 220.06 | music fades out |

---

## 4. Picture

| Property | Value |
|---|---|
| Frame | 1422×1080 (≈4:3), **24 fps**: shot natively at 24 on a cinema camera. **Not copied** (decided 2026-12-01): customers' phones record 30 fps, and turning 30 into 24 drops one frame in five, a regular stutter in every movement. Our films stay at the source's 30; the look comes from the grade, not the frame rate. |
| Cameras | two locked-off wides (A front, B from the left) and a medium (M), all on tripods; B-roll handheld |
| A framing | subject centre-left, full body, about 35–40% of frame height; camera at about seated-eye height; lamps, window and candle in shot |
| Eyeline | toward the interviewer just beside camera, never into the lens *(by eye)* |
| What M is for | **four of its five uses carry a highlight bar or a laugh**; it is the emphasis angle |
| Angle changes | every trim inside an answer is an A↔B change, so no jump cut ever shows |
| Grade (5 frames) | black point Y≈28 (lifted, matte), white point Y≈165–172 (soft roll-off), mean Y≈90 (moody), V≈139 / U≈114 (amber), saturation ≈19 (restrained) |
| Vignette | the four corners average 0.59 of the centre's brightness (compare.py's measure; partly the room, partly the grade) |
| Photo entry | three one-frame flashes of the print on the wide (29.00–29.75), a soft blur, then the photo full-frame inside a **pale glowing oval vignette**; a **punch-in cut** (not a push) 1.7 s later |
| Group photo | full-frame, very slow push-in over 4.3 s *(by eye)* |
| B-roll | 11 inserts, 2.2–4.0 s (median 2.8 s); 6 of 11 sit in the family answer; all of real family, at the event the answer is about |

---

## 5. Text system

One family of type for nearly everything: **a thin neo-grotesque sans, white,
small, single line, words spread across a wide measure with large uneven gaps**
*(by eye; closest common face is Helvetica Neue Light)*. Measured at 1080p:

| Treatment | Where | Size | Layout | In | Hold / out |
|---|---|---|---|---|---|
| **Opening line** | centre, y≈530–560 | cap ≈2.5–3% of height | one line, normal spacing, ~50% of width | hard on at 0.25 s on black | stays while the picture fades up from black (1.33→3.3 s); gone at the cut to black (8.9 s) |
| **Main title** | centre, y≈520–570 | ≈4% | 3–4 words spread over 14–88% of width | hard cut to black, then 0.5 s of nothing; first words fade in together over **1.25 s**; **last word follows with its own 1.3 s fade** | the picture fades up beneath it (11.3→12.8 s); the title stays over picture to ≈16.9 s |
| **Question card on black** | centre | ≈3% | words spread over 7–93% of width | hard on with the cut (≤2 frames) | 1.4 s on black, then the picture fades up 0.4 s and the text stays over it ≈3 s more |
| **Question over picture** | centre or bottom | ≈3% | spread | hard on | for the interviewer's ask |
| **Question dip** | centre | ≈3% | spread | the picture darkens nearly to black under the text | 1 s dark, a 2 s fade back up, text holds ≈5 s |
| **Caption** | bottom, y≈990–1050 | ≈2.5% | spread over 30–93% of width | hard on, a phrase at a time | until the phrase ends; **only key lines are captioned (about a third of the speech)** |
| **Highlight A: build on black** | centre | ≈2% | normal spacing | hard cut to black; **words appear one by one as she says them** | 2 s, hard cut back to picture |
| **Highlight B: one word on black** | centre | ≈2% | single word | hard cut to black | 0.83 s |
| **Highlight C: side bar** | white bar ≈12% of width at the right edge, full height, on the M angle | ≈2% | words stacked vertically, black text; or one word's letters stacked, word by word in time with speech | with the cut | the whole M shot (2.7–3.1 s) |
| **Highlight D: caps band** | full-width white band at y≈72–82%, on M | ≈2% | UPPERCASE black, **tracking widens slowly over the 5 s** | with the cut | the whole M shot |
| **Callback graphic** | centre, black | ≈29% of height | the keepsake's own printed slogan, as an image | hard on with the cut | 1.8 s, then a 2.2 s fade out |
| **End title** | as the main title | ≈4% | spread | "102 years of" fades in 196.2→197.4, last word 197.5→198.9 | the first words fade out ≈201.3→202.2; **the last word lingers** and fades after |
| **Bonus card** | centre | ≈4% | spread | fades in ≈203.5–205.5 | holds to ≈207, then black; **the bonus ask plays over the black** |
| **Dedication** | centre | ≈4% | spread over 19–81% of width | **4.3 s of black first**, then hard on at 220.06 | holds 2.3 s, a 2.1 s fade out, then 1.8 s of black |

---

## 6. Transitions

The grammar is strict and short:

- **Into black: always a hard cut.**
- **Out of black: always a fade-up**, 0.4–2.0 s (opening 1.8–2.0 s, title
  1.5 s, Q2 0.4 s, Q4 2.0 s). Highlights on black are the exception: they cut
  back hard.
- **Picture to picture: hard cut**, always. No crossfades between shots
  anywhere in the film.
- **Photo in:** a flicker (three single frames), a blur, then a cut. **Photo
  punch:** a cut to a tighter crop.
- **Text: hard on**, except titles, which fade per word, and the dedication,
  which fades out.

---

## 7. Sound

| Property | Value |
|---|---|
| Integrated | −16.4 LUFS |
| Voice (momentary median) | ≈ −17 LUFS |
| Gaps (the music bed on its own) | ≈ −27 LUFS momentary, **about 10 dB under the voice** (9.8 dB by compare.py) |
| Music behaviour | a soft, steady bed; **no swells** on b-roll or cards; over the end titles it sits at −22 to −25, louder than in gaps but still under where the voice was |
| Music in | at the main title, not the opening *(inferred; whisper marks music there and the open is natural sound)* |
| Music out | fades with the dedication (−26 at 219 s, −43 by 222 s) |
| Interviewer | heard asking Q1, Q2 and Q4, and the bonus over black; Q3 has none |
| Laughter / banter | kept, several times; part of the warmth |
| Highlights on black | her voice carries straight through the black |
| Natural sound | the candid open and the keepsake moment use their own sound, unscored |

---

## 8. Edit rules this film follows

Each rule is written to be checked against a render.

1. A film is identity + 3–5 questions + bonus, at 3:30–3:50. Answers run
   20–60 s; the richest answer gets about a quarter of the runtime.
2. It opens on a candid moment with sound (≈9 s), not on an answer.
3. Every text that starts on black stays as the picture fades up beneath it.
4. At most 2 question cards are full black inside the body; the rest go over
   picture, or dip, or are dropped when the subject raises the topic herself.
5. Into black is a cut; out of black is a fade-up of 0.4–2.0 s. Shots never
   crossfade into each other.
6. Every internal trim is hidden. No framing is held over ≈8 s while she
   talks. *(The reference hides trims with a second camera; for one
   self-filmed phone, see §12.)*
7. 4–6 highlight moments, each a different treatment, each on a tighter
   framing or on black, each 0.8–5 s.
8. Captions cover about a third of the speech: the key line of each answer.
9. B-roll: 8–12 inserts of 2–4 s, about the answer they sit under, always
   under continuing speech.
10. Music is a bed ~10 dB under the voice. It starts at the title and leaves
    with the dedication.
11. The keepsake is shown being handed over, followed by the group photo, then
    the keepsake as a graphic on black.
12. End: end title (last word lingers) → bonus card with the ask over black →
    bonus answer → ≈4 s of black → dedication → black.

---

## 9. What is fixed and what changes per person

| Fixed (the film's DNA) | Per person (from capture and details) |
|---|---|
| Beat order, rules 1–12 | age, relationship, name, nickname; their words in every text key |
| Type family, sizes, positions, spacing, timing | which lines are highlighted and captioned (chosen from their transcript by a cheap model; rules as fallback) |
| Transition grammar, the photo flicker, the vignette | their photographs, b-roll, keepsake and group photo |
| Grade (lifted blacks, soft whites, amber, vignette) | how long each answer runs, and so the film's exact length |
| Music bed level and behaviour | which bed (one of the licensed set) |
| How trims are hidden (§12) | where the trims fall (from word timings) |
| — | **capture mode:** with someone asking, or on their own (§12) |

---

### Where every text comes from

| Text in the reference | Source |
|---|---|
| Opening line ("I interviewed my 102 year old great grandma") | details: age, relationship |
| Main and end title ("102 years of wisdom") | details: age, plus the template's noun |
| Name and age captions in the identity beat | details: name, any earlier or other name, age, birth year |
| Dedication ("love you Grandma Dottie") | details: what the filmer calls them |
| "plus a bonus question" | template constant |
| Callback graphic | the keepsake's own photo, cut out on black |
| 4–6 highlights and their treatments | transcript, chosen by the model |
| The key caption line of each answer | transcript, chosen by the model |

Everything about who the person *is* is typed by the customer and never
guessed. Only what they *said* is chosen.

---

## 10. What capture must collect to make this film

- **Video:** a candid clip of settling in, *with sound*, recorded before the
  first question.
- **Video:** one identity take covering name, age, birth year and nickname.
- **Video:** 3–5 answers of 20–60 s each, from a phone propped or on a stand
  (never handheld), wide enough to show the chair and the room, lamps on, at
  the highest resolution the phone gives. With someone asking, their question
  is audible in the same take; on their own, the question is on screen (§12).
- **Photo:** one photograph of them young.
- **Video or photo:** 8–12 clips of family, at a real gathering if possible,
  ≥4 s each.
- **Video:** the keepsake being handed to them and held up to the camera.
- **Photo:** a group photo of the family.
- **Video:** a bonus question, ideally about the person filming.

**How capture gets it (Block 6, life-advice@2):** the story chapter's intro is a
setup check (live camera with a framing outline, a light check, a sound meter, a
test sentence played back, and the look in five lines); then "Will someone ask
the questions?"; then the candid clip and the answers. While an answer is
recorded, a pause brings up the question's next follow-up. Straight after each
take the browser reviews it (upright phone, no face, too quiet, distorting,
backlit or dark, short) in a sentence or two, with *Again* and *Keep it*.
Clips count down to their minimum (`take.atLeast`) and cannot be kept below
it. The overview predicts the film's length from the speech recorded so far
(`filmLength`, `predictFilmSeconds`).

---

## 11. What the engine cannot do yet

| Needed | Today |
|---|---|
| ~~24 fps~~ not copied (§4): stays at 30, the phones' rate | 30 fps |
| Grade: lift, roll-off, amber, vignette | **built (Block 1):** each picture's levels and warmth measured at ingest and matched to the template's grade; vignette; checked on four real takes and photos |
| Text that carries from black over a fade-up | **built (Block 2):** `carryMs` on a title or black card keeps its text up over what follows; never over another card |
| Words spread across a measure; last word delayed | **built (Block 2):** the template's `spread` lays a line across a measure that grows with its words; the `finalWord` reveal and exit; `cut` for hard-on cards |
| Highlight A (build in time with speech), B (one word), C (side bar), D (caps band, widening tracking) | **built (Block 3):** `highlights` on a speech segment (`build`, `word`, `sideBar`, `sideBarLetters`, `capsBand`), timed from the words; on-black ones draw their own black, captions step aside; at most 6 of 0.8–5 s. The editor places them, on the tightest framing, in Blocks 4–5 |
| Photo flicker-in, glow vignette, punch-in cut | **built (Block 1, used Block 5):** life-advice@2's early photograph flickers in over the identity take with its glow; the punch-in is the cover planner's reframing (Block 4) |
| Trims hidden by cover first, then a framing change (§12) | **built (Block 4):** `planCoverage` lays an answer's b-roll or photo over its trims, reframes the rest (1.0 and a tighter crop moved sideways: 1.08 at 1080p, 1.25 at 4K), allows one jump cut only on a sentence end, breaks holds over 8 s; the tightest step (1.15 / 1.5) is kept for emphasis, moved away from a side bar. Validator warns past 1.15× enlargement |
| Question dip (picture darkened under text) | **built (Block 2):** `dim` on a question prompt |
| Interviewer audio from the same take | **built in the editor (Block 4):** with `interviewer: "asking"` the ask is found at the start of the take by its wording (`findAsk`) and heard over the subject listening; otherwise the question goes on screen. **Capture asks (Block 6):** a choice step before the first take ("Will someone ask the questions?") writes `config.interviewer` |
| Candid open and keepsake with their own sound | **built (Block 4):** `sound` on a b-roll segment, never over a voice (CLIP_SOUND_OVER_SPEECH); the music ducks under it. The editor gives it to the candid open and a keepsake clip, each on a cut |
| Captions on key lines only | **built (Blocks 2, 5):** `keyLines` on speech and the `key-lines` policy; life-advice@2 marks about a third of each answer (`captionShare`) |
| Choosing highlight and caption lines | **rules built (Block 5):** `pickHighlight` and `pickKeyLines` (packages/editors/src/lines.ts) choose short whole lines with weighty words, never the question's moment, never two highlights crowding one moment. **model built (Block 5b):** Claude Haiku 5.5 picks highlight lines, one word and caption lines from each take's transcript right after transcription (packages/pipeline/src/select/chooseLines.ts), stored as `selection.lines`; the editor finds each quote in the captions (`findQuote`) and tries it first, under the same limits, and the rules choose wherever a pick is missing or does not fit |
| The end sequence (rules 11–12) | **built (Block 5):** a photo shown whole and small on black (`onBlack`) for the callback, a segment fading out on its own (`fadeOutMs`) for the callback and the dedication, the bonus card and the ask over black, 4 s of black before the dedication; a prompt can be heard over a card that shows its words (`hideText`) |
| Rules 1–12 in one editor | **built (Block 5):** the `life-advice-2` editor cuts life-advice@2, offered on the chooser since Block 6 built its capture. Many short b-roll excerpts cut from one gathering and spread through each answer by the planner |

---

## 12. One self-filmed phone: how the camera-dependent parts translate

The reference had a filmmaker, two tripods, a third camera and someone asking
the questions. Our customers film themselves on one phone. Most of the
grammar (text, black, transitions, sound, grade, highlights, b-roll, ending)
needs no second camera. **Three things do**, and each needs a single-camera
equivalent that keeps what the original was *for*.

### What one phone can and cannot fake

Browser takes so far are 1920×1080 (38 of 39). A 4:3 crop of that is
1440×1080, exactly our output, so **any tighter framing means enlarging**.
Up to about 1.15× is not noticeable; the reference's medium is about 2×
tighter than its wide, and at 1080p that would be visibly soft. A 4K take
would allow ~1.5×. Whether phones' browsers will give 4K is untested, and
it is the first thing to measure on real devices (Block 7).

### 1. Hiding trims (the reference's A↔B cut)

What it is for: never letting a cut inside an answer show as a jump.
Single-camera grammar, in order of preference:

1. **Cover the trim** with something the reference already uses there:
   b-roll, a photograph, or a highlight on black, laid over continuing speech.
   The reference places its b-roll and its black highlights in mid-answer; we
   choose trim points to land under them, not the other way round.
2. **Change framing at the trim:** alternate full frame (1.0) and a tighter
   framing (≈1.15 at 1080p, up to ≈1.5 at 4K), offset slightly so the eyes
   move. The change is smaller than A↔B, but it reads as an edit, not a
   glitch.
3. **Otherwise, a straight jump cut,** allowed only on a sentence boundary and
   at most once per answer. A self-filmed film may show its seams a little;
   it must not stutter.

Rule 6 is unchanged: no framing held over ≈8 s while they talk.

### 2. The emphasis angle (the reference's M)

What it is for: a visual change that says "this line matters". Single
camera: the **tightest allowed framing**, which is used *only* for highlights
and laughs, so it keeps its meaning. The side bar and caps band sit on it
exactly as on M. The side bar needs empty space beside the subject: with a
centred subject, offset the crop toward the side away from the bar.

### 3. The interviewer

What it is for: the film is a conversation, and you can hear that it is.
Capture asks **one question up front: is someone asking the questions, or
are you doing this on your own?**

| | Someone asking | On their own |
|---|---|---|
| The ask | heard, from the same take (`live-interviewer`) | not heard; the question is on screen (`text-only`): card on black, over picture, or dip, per rule 4 |
| Eyeline | at the asker, just beside the lens | into the lens; the question is shown near the lens so the eyes stay there |
| Candid open | the asker films them settling in | prop the phone, press record, walk in and sit down |
| Keepsake | handed to them on camera | they pick it up and hold it to the camera, saying what it is |
| Bonus | about the asker | about whoever the film is for |
| Laughter | kept | there is less of it; nothing replaces it, so cut nothing that has it |

The text system already covers question-on-screen. Only the source of the
ask changes, so one template carries both modes.

### What this changes elsewhere

- §8 rule 6 now points here; rule 7 says "a tighter framing", not "the
  medium".
- §9: the capture mode is a per-person choice.
- §10: resolution is the highest available; the ask depends on the mode.
- §11: trims must be placed against cover, not only punched.
- Capture's setup check measures the take's resolution and says plainly when
  a phone can only give 1080p.

---

## 13. Still to confirm by ear

- Exactly where the music enters, and whether anything plays under the
  candid open.
- Whether the bed is one continuous cue or several.
- How loud the interviewer is compared with the subject.

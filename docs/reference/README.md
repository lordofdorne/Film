# From a reference film to a template

Every film type we sell starts as a film somebody else made, that we want to
be able to make for anybody. This is the workflow for turning that film into
a template, written down after doing it for `life-advice`, so the next one
(the kids film) runs the same way.

**The rule this rests on:** we do not guess what makes a film good. We
measure the reference, write its grammar down as numbers and rules, build
those, then measure our own render the same way and compare.

---

## 1. Choose the reference, and say why

One film, not a mood board. Write down its link, its length, and in one line
what it does that we want. If two films are mixed, every disagreement becomes
a judgement call nobody can check.

## 2. Measure it

```bash
brew install yt-dlp ffmpeg whisper-cpp     # once
python3 -m venv /tmp/refenv && /tmp/refenv/bin/pip install numpy
PATH=/tmp/refenv/bin:$PATH scripts/reference/analyze.sh "<url or file>" /tmp/ref-<name>
```

Always write to a scratch directory, never into the repo: the film and its
words belong to somebody else, and this repo is public. The script produces
the cut list, black stretches with their fade-ups, loudness of voice against
the gaps, a transcript with word timings, the grade, a contact sheet every
2 s, and one frame per shot. See the header of `analyze.sh` for each file.

## 3. Read it by eye

- `shots.jpg`: label every shot (angle, b-roll, photo, black, text).
- `sheets/`: find every text event and every unusual transition.
- `strip.sh` (6 fps) on each text event and transition: how it enters, what
  it sits on, how it leaves.
- `text_events.py` on each text event: when each word fades in and out. It is
  reliable on black; over picture, trust the strip.

## 4. Write the spec

Copy the shape of [life-advice-reference.md](life-advice-reference.md), all
thirteen sections:

1. The film in one paragraph
2. Runtime budget per beat
3. Shot list
4. Picture: frame, fps, angles, framing, grade, photo treatment
5. Text system, with every treatment's size, position, layout and timing
6. Transition grammar
7. Sound: levels, music behaviour, the interviewer, natural sound
8. Edit rules, each one checkable against a render
9. Fixed DNA versus what changes per person
10. What capture must collect
11. What the engine cannot do yet
12. How each camera-dependent part translates to one self-filmed phone
13. What is still unconfirmed

Mark how sure each line is: measured, *(by eye)*, or *(inferred)*. Never put
a transcript, a frame, or anything the subject said into the repo.

## 5. The owner signs the spec off

"Is this the film?" answered against the spec, before any code. Anything in
§13 gets checked by ear here.

## 6. Turn the spec into a template

| Spec section | Becomes |
|---|---|
| §2 beats, §8 rules 1, 2, 11, 12 | `structure`, `beatSources`, `targetDurationMs` |
| §2 answer lengths | each question's `take` (`goodFrom` / `goodTo` / `max`) and `shareSeconds` |
| §5 text, §6 transitions | `styling`, text keys, the transition and reveal values in `editing` |
| §4 framing, §8 rules 5–9 | the editor's rules (angle switching, highlights, captions, b-roll) |
| §7 sound | the bed level and ducking in the template's audio settings |
| §9 per-person column | details steps and text interpolation |
| §10 capture | chapters, steps, slots, coaching copy, follow-ups |
| §12 one-phone grammar | the editor's trim placement and framing rules; capture's mode question |
| §11 engine gaps | build blocks; each new capability gets golden frames in `packages/render/test/golden` |

The film's grammar lives in the template and its editor (`packages/editors/src/<type>/`).
Shared craft (text treatments, grade, transitions) goes in `@film/render`
and the editor toolkit, so the next template gets it for free.

## 7. Check our film against the reference

Write the spec's numbers into `docs/reference/<template>.targets.json`
(reference value, accepted range, spec section; mark the colour metrics
`scene_dependent`), then:

```bash
pnpm conformance
```

`scripts/conformance/build-test-film.ts` builds a stand-in film: answers in
the Mac's built-in voice from neutral sentences, a synthetic room, the
generated fixtures. It runs through the template's real editor, is rendered
with `scripts/render-project.ts`, measured with `analyze.sh` exactly as the
reference was, and printed against the targets by
`scripts/reference/compare.py`. Any real render you are allowed to look at
can be added as another column (`EXTRA="name=<analysis-dir>,<edl.json>"`).
A synthetic film's colour rows are shown in brackets and not scored: its room
is not a real room. The rows:

| Check | From the spec |
|---|---|
| Runtime | §2 total |
| Shot length median / max held framing | §3, rule 6 |
| Black inside the body; fade-up lengths | §3, §6 |
| Highlight count and treatments | §5, rule 7 |
| Share of speech captioned | rule 8 |
| B-roll count and lengths | §4, rule 9 |
| Voice minus gaps (dB); music in/out | §7 |
| Black point, white point, warmth, vignette | §4 |
| fps | §4 |

A template is done when every row is within tolerance. Then one real
person walks through capture, and their film is checked the same way.

## 8. Write it down

Add the template's checkpoint section. Note anything the reference did that
we chose not to copy, and why.

---

## References analysed

| Template | Reference | Spec |
|---|---|---|
| `life-advice` | "102 Year Old Gives Life Advice" (YouTube, 3:46) | [life-advice-reference.md](life-advice-reference.md) |
| kids | — | — |

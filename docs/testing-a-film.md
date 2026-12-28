# Testing a film without filming

Nobody should have to record to find out whether a change works. Three commands, from quickest to slowest:

| Changed | Run | Takes |
|---|---|---|
| The edit: cuts, cards, timing, music | `pnpm film:test` | a few seconds |
| Ingest, transcription, anything before the edit | `pnpm film:test --fresh` | about a minute and a half |
| The renderer, or the finished file | `pnpm film:test --render` | several minutes, then `out/test-standard.mp4` |
| Recording, playback, uploading | `pnpm camera:test` | under a minute |

`pnpm film:test` prints the length, what changed since the last cut shot by shot, the automatic review's notes and a link. The film keeps its address between cuts, so reload the page. To watch it, run `pnpm site:test` in another terminal. That site has sign-in off and answers this machine only. `camera:test` needs it running too, rebuilt with the change being tested.

## The clips

`clips/standard/` holds one file per capture step, named for the step (`longevity.mov`, `photo_early.jpg`), and `film.json` with the typed answers. They are recordings of real people and this repository is public, so `clips/` is ignored by git, and these commands always use the local store.

Keep any film's recordings as another set, and use it:

```bash
pnpm film:test save <film id> <name>
pnpm film:test --set <name>
```

To replace one clip, put the new file in the folder under the same name and run with `--fresh`.

## When somebody does have to film

- A new question or a new kind of clip that no set has.
- How a real phone's camera, microphone or Safari behaves. `camera:test` uses Chrome's pretend camera.
- Whether a person finds the screens clear.

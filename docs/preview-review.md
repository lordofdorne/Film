# Reviewing a film before approval

Open the unapproved preview. Under **How we fitted the answers**, expand **What we left out** and choose **Keep this moment**. The editor reads the passage from the timed recording, keeps the speech in the current cut and adds the omitted thought in source order. It can exceed the original time budget. Review the old and new runtimes and play the new version before approving.

The server validates each new cut before saving it. A failed edit leaves the previous version available. Other tabs must refresh before approving or editing. Restoring a passage requires word timings. Earlier versions remain in version history in the database. The preview has no undo control.

## What the automatic review checks

**Moments to check** offers playback from 1.5 seconds before a possible problem. It shows the first occurrence of each issue and does not block approval.

- A hard cut into a shot shorter than 1.5 seconds.
- A skip of over 100 ms in the same interview recording with unchanged framing.
- Over eight seconds in the same interview framing.
- Missing, silent or very quiet source audio (below −40 LUFS) in a recording used for sound. This measures the source before normalisation. A muted cutaway cannot trigger the audio note.

Newly ingested silent cutaways up to three minutes long are scored four times per second. The editor favours steady, well-exposed footage with detail near the centre of the output crop. Movement can be intentional and centred detail can be background texture. Check the subject in the preview. The editor retains template timing for older recordings without scores, longer clips and sampling failures. The candid opening and keepsake retain their original sound and timing.

## Profiling on a phone

1. Sign in on the phone and append `?profile=1` to the project preview URL. Reload for each run.
2. Tap play and let the film run through several cuts without scrubbing. Check **Local playback profile** below the player.
3. Compare the same film over Wi-Fi and cellular, then replay from a warm cache. Record device, browser, network and the displayed numbers. A cold start and a replay can behave differently.

First advance measures play to the first player frame update. Buffering uses player waiting and resume events. A wait starting within half a second of a visual boundary counts as near a cut. The longest completed wait includes its position in the film. Paused time is excluded. These measurements describe the player timeline and exclude page load and final rendering. The profile lives in memory and sends no diagnostics to a server.

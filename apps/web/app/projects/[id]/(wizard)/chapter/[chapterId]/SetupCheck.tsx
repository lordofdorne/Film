"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { SetupCheck as SetupCheckData } from "@film/templates";

import { Button, Icon } from "../../../../../../src/ui/index";
import { useCamera } from "../../../CaptureProvider";
import { useMeters, type LightVerdict } from "../../../useMeters";

/**
 * Two minutes before the first question: the camera on, with the outline
 * every take in this chapter will show, a light check, a sound meter, and a
 * test sentence recorded and played straight back.
 *
 * It teaches the look as much as it checks it — the template's own lines
 * about lamps, a propped phone and where to look sit beside the picture they
 * describe. Never a gate: Begin works whether or not anybody presses a thing
 * here. Every word specific to a film comes from the template.
 */

const TEST_SECONDS = 5;

const LIGHT_SAID: Readonly<Record<Exclude<LightVerdict, null>, string>> = {
  good: "The light looks good.",
  dark: "A little dark — another lamp on, near them.",
  backlit: "The light is behind them. Turn them, or the phone, to face it.",
};

export const SetupCheck = ({ setup }: { readonly setup: SetupCheckData }) => {
  const { acquire, letGo, stream, canFlip, flip, facing } = useCamera();
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [playback, setPlayback] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { reading, levelRef } = useMeters(stream, videoRef, on);

  const turnOn = useCallback(async () => {
    setError(null);
    try {
      await acquire("video");
      setOn(true);
    } catch {
      setError("No camera or microphone available. Check the browser’s permission.");
    }
  }, [acquire]);

  useEffect(() => {
    const video = videoRef.current;
    if (!on || video === null || stream === null) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    void video.play().catch(() => undefined);
  }, [on, stream]);

  // Leaving lets the camera go; the first question picks it straight up.
  useEffect(() => letGo, [letGo]);
  useEffect(() => () => { if (playback !== null) URL.revokeObjectURL(playback); }, [playback]);

  /** A few seconds of them talking, played back: the only real sound check. */
  const test = useCallback(() => {
    if (stream === null || typeof MediaRecorder === "undefined") return;
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
    recorder.onstop = () => {
      setTesting(false);
      setPlayback(URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType })));
    };
    setPlayback(null);
    setTesting(true);
    recorder.start();
    setTimeout(() => { if (recorder.state !== "inactive") recorder.stop(); }, TEST_SECONDS * 1000);
  }, [stream]);

  return (
    <section className="stack-4 setup" aria-labelledby="setup-title">
      <h2 id="setup-title" className="heading">
        Set up the shot
      </h2>
      <ul className="list wz-prepare">
        {setup.look.map((line) => (
          <li key={line}>
            <span className="wz-prepare__tick" aria-hidden>
              <Icon name="check" size={16} strokeWidth={2.4} />
            </span>
            {line}
          </li>
        ))}
      </ul>

      {!on ? (
        <Button variant="secondary" onClick={() => { void turnOn(); }}>
          <Icon name="video" size={18} />
          Check the camera, light and sound
        </Button>
      ) : (
        <>
          <div className="vf vf--filled">
            <video ref={videoRef} autoPlay muted playsInline className="vf__media vf__media--live" />
            {canFlip && (
              <button
                type="button"
                className="vf__flip"
                aria-label={facing === "user" ? "Use the back camera" : "Use the front camera"}
                onClick={() => { void flip().catch(() => { setError("That camera would not open."); }); }}
              >
                <Icon name="flip" size={22} />
              </button>
            )}
            <span className="vf__outline" aria-hidden>
              <span className="vf__eyeline" />
            </span>
          </div>
          <div className="setup__meters">
            <p className={`setup__light setup__light--${reading.light ?? "waiting"}`} role="status">
              {reading.portrait === true
                ? "The phone is upright. Turn it on its side: the film is wide."
                : reading.light === null
                  ? "Checking the light…"
                  : LIGHT_SAID[reading.light]}
            </p>
            <div className="setup__sound">
              <span className="tiny">Sound</span>
              <span className="setup__track" aria-hidden>
                <span className="setup__level" ref={levelRef} />
              </span>
            </div>
          </div>
          <p className="muted">
            Ask them: “{setup.testLine}” — then listen back. If you can hear them clearly over the
            room, so will the film.
          </p>
          <div className="row">
            <Button variant="ghost" onClick={test} pending={testing} disabled={testing}>
              <span className="ui-rec-dot" aria-hidden />
              {testing ? "Listening…" : playback === null ? `Record ${String(TEST_SECONDS)} seconds` : "Try again"}
            </Button>
          </div>
          {playback !== null && (
            <video src={playback} controls playsInline className="setup__playback" aria-label="The test, played back" />
          )}
        </>
      )}
      {error !== null && (
        <p className="note note--error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
};

"use client";

import type { FilmProps } from "@film/render/composition";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { PlayerRef } from "@remotion/player";
import { useRef, useCallback, useMemo, useState, useTransition, type ReactNode } from "react";
import { approveEdlVersion, keepMoment } from "../../../src/server/actions";
import type { AssetWarning, ProjectSummary } from "../../../src/server/project";
import { Button, Chip, Icon, Notice, Skeleton } from "../../../src/ui/index";
import { DeleteFilmButton } from "./DeleteFilmButton";
import { FittedAnswers } from "./FittedAnswers";

/**
 * The player, fetched only when there is a film to play.
 *
 * Remotion's player and the composition are most of this page's JavaScript —
 * about 100 KB, measured — and the same URL is the capture overview for the
 * whole of capture, which never draws a frame. Split out, the overview stops
 * paying for it, and the preview draws a placeholder of exactly the player's
 * shape until it lands, so nothing below it moves.
 *
 * `ssr: false` because the player measures its container and starts a
 * timeline: there is nothing useful to render on the server.
 */
const FilmPlayer = dynamic(() => import("./FilmPlayer").then((m) => m.FilmPlayer), {
  ssr: false,
  loading: () => <Skeleton height="100%" className="player-frame__placeholder" />,
});

/**
 * The preview is the SAME composition the render worker uses.
 *
 * Not a mock-up of it, not a second implementation — the identical React tree,
 * given the identical EDL. Everything the customer approves here is what gets
 * rendered: timing, framing, captions, transitions, ducking. Only media
 * playback differs, because a browser plays video and a worker extracts frames.
 */
export const PreviewClient = ({
  summary,
  props,
  delivery,
}: {
  readonly summary: ProjectSummary;
  readonly props: FilmProps;
  /**
   * The delivery panel, rendered by the server page and passed through.
   *
   * A node rather than a prop object: this component is the preview, and
   * giving it the delivery state to interpret would make it two things. It
   * only decides where the panel sits, which is above the player — once the
   * film is finished, downloading it is what the page is for.
   */
  readonly delivery: ReactNode;
}) => {
  const router = useRouter();
  const player = useRef<PlayerRef>(null);
  const [profile, setProfile] = useState("");
  const [approving, startTransition] = useTransition();
  const [restoring, startRestore] = useTransition();
  const pending = approving || restoring;
  const [error, setError] = useState<string | null>(null);
  const [approved, setApproved] = useState(summary.approved);
  const [acknowledged, setAcknowledged] = useState<Set<string>>(new Set());

  const outstanding = useMemo(
    () => summary.warnings.filter((w) => !acknowledged.has(warningKey(w))),
    [acknowledged, summary.warnings],
  );

  const acknowledge = useCallback((w: AssetWarning) => {
    setAcknowledged((prev) => new Set(prev).add(warningKey(w)));
  }, []);

  const approve = useCallback(() => {
    setError(null);
    startTransition(async () => {
      // Who is approving, and under which template, is the server's to know.
      const result = await approveEdlVersion(summary.id, summary.edlVersionId);
      if (result.ok) {
        setApproved(true);
        // The server now has a render to report on; the delivery panel it
        // draws replaces the note below as soon as the page re-renders.
        router.refresh();
      } else setError(result.error);
    });
  }, [router, summary.edlVersionId, summary.id]);

  const restore = (id: string, index: number) => {
    setError(null);
    startRestore(async () => {
      const result = await keepMoment(summary.id, summary.edlVersionId, id, index);
      if (!result.ok) setError(result.error);
      else {
        router.refresh();
        window.scrollTo({ top: 0 });
      }
    });
  };

  const name = summary.subject.displayName ?? summary.subject.subjectName;

  return (
    <main className="page film-page">
      <header className="film-page__head">
        <p className="eyebrow">{approved ? "Your film" : summary.edlVersion === 1 ? "Your first cut" : `Your revised cut · Version ${summary.edlVersion}`}</p>
        <h1 className="display">{name}’s film</h1>
        <div className="row">
          <Chip>
            <Icon name="clock" size={14} />
            {formatDuration(props.edl.totalDurationMs)}
          </Chip>
          {approved ? <Chip tone="success">Approved</Chip> : <Chip tone="accent">Waiting for you</Chip>}
        </div>
      </header>

      {!approved && summary.previousDurationMs !== undefined && (
        <Notice tone="success" title="Your moment is back">
          The previous cut ran {formatDuration(summary.previousDurationMs)}.
          Watch the revised {formatDuration(props.edl.totalDurationMs)} cut before approving.
        </Notice>
      )}

      {approved && !summary.approved ? (
        <Notice tone="success" title="Approved">
          We are making the full-quality film now. It usually takes a few minutes.
        </Notice>
      ) : (
        delivery
      )}

      <div
        className="player-frame"
        style={{ aspectRatio: `${String(props.format.width)} / ${String(props.format.height)}` }}
      >
        <FilmPlayer props={props} player={player} onProfile={setProfile} />
      </div>

      {/*
        The preview is not acoustically identical to delivery. Final loudness
        mastering happens in FFmpeg after Remotion finishes, so levels here are
        close but not final. Saying so is more honest than letting someone
        conclude the mix is broken.
      */}
      <p className="tiny">
        Picture and timing are exactly what you will get. Sound levels are evened out in the
        final file, so they may differ a little from what you hear here.
      </p>

      {profile && <output className="tiny">Local playback profile · {profile}</output>}
      {!approved && (
        <div className="film-page__review">
          {summary.review.length > 0 && (
            <section className="ui-card stack-4" aria-labelledby="review-title">
              <h2 className="heading" id="review-title">Moments to check</h2>
              <p className="muted">Tap a time to watch from just before it. These suggestions are optional.</p>
              <ul className="list stack-4">
                {summary.review.map((note) => (
                  <li key={note.code} className="review-moment">
                    <Button variant="ghost" onClick={(event) => {
                      const current = player.current;
                      if (!current) return;
                      current.seekTo(Math.floor(Math.max(0, note.atMs - 1500) * props.format.fps / 1000));
                      current.getContainerNode()?.scrollIntoView({ block: "center" });
                      current.play(event);
                    }}>
                      <Icon name="play" size={16} /> {formatDuration(note.atMs)}
                    </Button>
                    <span>{note.message}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {summary.warnings.length > 0 && (
            <section className="ui-card stack-4" aria-labelledby="warnings-title">
              <div>
                <h2 id="warnings-title" className="heading">
                  Worth knowing before you approve
                  {outstanding.length > 0 && <span className="badge">{outstanding.length}</span>}
                </h2>
                <p className="muted">These never stop you — you just have to see them first.</p>
              </div>
              <ul className="list film-warnings">
                {summary.warnings.map((w) => {
                  const key = warningKey(w);
                  const done = acknowledged.has(key);
                  return (
                    <li key={key} className={done ? "film-warning film-warning--done" : "film-warning"}>
                      <Icon name={done ? "check" : "alert"} size={20} className="film-warning__icon" />
                      <div className="film-warning__text">
                        <strong>{w.label}</strong>
                        <span>{w.message}</span>
                      </div>
                      <Button
                        variant={done ? "quiet" : "ghost"}
                        onClick={() => { acknowledge(w); }}
                        disabled={done}
                      >
                        {done ? "Seen" : "Got it"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {restoring && <p role="status">Adding your moment back into the film…</p>}
          <FittedAnswers fitted={summary.fitted} pending={pending} onKeep={restore} />
          {error !== null && <Notice tone="error">{error}</Notice>}

          <section className="ui-card film-approve" aria-labelledby="approve-title">
            <div>
              <h2 id="approve-title" className="title">Happy with it?</h2>
              <p className="muted">
                Approving makes the full-quality film for you to download. It takes a few
                minutes, and you can close the page while it does.
              </p>
            </div>
            <Button size="lg" onClick={approve} pending={approving} disabled={pending || outstanding.length > 0}>
              {approving ? "Approving…" : "Approve and make my film"}
            </Button>
            {outstanding.length > 0 && (
              <p className="tiny">
                {outstanding.length === 1 ? "One note" : `${String(outstanding.length)} notes`} above
                still to read first.
              </p>
            )}
          </section>
          {/* Not happy and not going to be: until it is approved, it can go. */}
          <div className="delete-film">
            <DeleteFilmButton projectId={summary.id} name={`${name}’s film`} />
          </div>
        </div>
      )}
    </main>
  );
};

const warningKey = (w: AssetWarning): string => `${w.assetId}:${w.code}`;

const formatDuration = (ms: number): string => {
  const total = Math.round(ms / 1000);
  return `${String(Math.floor(total / 60))}:${String(total % 60).padStart(2, "0")}`;
};


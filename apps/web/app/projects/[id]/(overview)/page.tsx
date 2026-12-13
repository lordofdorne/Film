import { notFound, redirect } from "next/navigation";
import { signedInToAccount } from "../../../../src/server/auth";
import { guardedWalkthrough, withThumbnails } from "../../../../src/server/capture";
import { loadDelivery, loadProjectForPreview } from "../../../../src/server/project";
import { DeliveryPanel } from "../DeliveryPanel";
import { FailedNote } from "../FailedNote";
import { Hub } from "../Hub";
import { PreviewClient } from "../PreviewClient";
import { WorkingNote } from "../WorkingNote";

/**
 * One URL for a film, whatever state it is in.
 *
 * While the project is capturing this is the hub — the home of the flow,
 * where somebody lands after choosing and returns after every capture. Once
 * the film has been handed over it is the preview and approval page. In
 * between — handed over, not yet composed — it says so and keeps checking,
 * because the worst page for that moment is a 404 with the customer's whole
 * film behind it.
 *
 * Server component: every read happens here, through Drizzle. Asset URLs are
 * resolved just before render and handed down as props. The client never
 * learns a storage key, never holds a credential, and never touches Postgres.
 */
export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  /**
   * Before anything is read, let alone rendered. This page approves films and
   * links to the download, so it is the surface where "anyone with the URL"
   * mattered most. Signed out sends them to sign in; somebody else's film
   * is a 404, because "not yours" confirms there is something there. The
   * rows are read alongside the check, and handed over only once it passes.
   */
  const walkthrough = await guardedWalkthrough(id, `/projects/${id}`);
  if (walkthrough === null) notFound();

  /**
   * The URLs are minted here, after the status is known, and only on the
   * branch that draws them.
   *
   * Below this line the page is a preview and an approval, and it reads the
   * walk-through only to find the address somebody typed. It has no pictures
   * on it at all, so it mints nothing.
   */
  if (walkthrough.status === "capturing") {
    const [hub, hasAccount] = await Promise.all([withThumbnails(walkthrough), signedInToAccount()]);
    return <Hub walkthrough={hub} hasAccount={hasAccount} />;
  }

  /**
   * Past capture, the film belongs to an account. Making it asked for one, so
   * this is somebody signed out since — or a film handed over before accounts
   * were required. Either way: sign in, and come straight back here.
   */
  if (!(await signedInToAccount())) redirect(`/signin?next=${encodeURIComponent(`/projects/${id}`)}`);

  /**
   * A film that failed says so, before anything reassuring is rendered.
   *
   * This check used to be only "is there a cut yet", and a project that dies
   * before compose has no cut and never will — so it fell through to
   * "Putting your film together" and refreshed itself for ever, while the
   * home page listed the same film as failed. Of two screens disagreeing
   * about one row, the comforting one was the lie.
   */
  if (walkthrough.status === "failed") return <FailedNote projectId={id} />;

  // Side by side: neither needs the other, and both are several queries.
  const [loaded, delivered] = await Promise.all([loadProjectForPreview(id), loadDelivery(id)]);
  if (loaded === null) {
    // Handed to the pipeline, nothing composed yet. The page between capture
    // and preview that used to be a 404.
    return <WorkingNote />;
  }

  const delivery = delivered ?? { kind: "unapproved" as const };

  return (
    <PreviewClient
      key={loaded.summary.edlVersionId}
      summary={loaded.summary}
      props={loaded.props}
      delivery={<DeliveryPanel key={delivery.kind} projectId={id} initial={delivery} />}
    />
  );
}

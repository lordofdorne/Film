import { memo } from "react";

import type { FittedNote } from "../../../src/server/project";
import { Button, Disclosure } from "../../../src/ui/index";

export const FittedAnswers = memo(function FittedAnswers({
  fitted, pending, onKeep,
}: {
  readonly pending?: boolean;
  readonly onKeep?: (id: string, index: number) => void;
  readonly fitted: readonly FittedNote[];
}) {
  if (fitted.length === 0) return null;
  return (
    <section className="ui-card stack-4" aria-labelledby="fitted-title">
      <div>
        <h2 id="fitted-title" className="heading">
          How we fitted the answers
        </h2>
        <p className="muted">
          Each answer has a share of the film, so the whole of it keeps its shape. Where
          more was said, we kept the strongest whole sentences, in the order they were said — never
          part of one. Every recording is still kept in full.
        </p>
      </div>
      <ul className="list fitted">
        {fitted.map((f) => (
          <li key={f.questionId} className="fitted__item">
            <p className="fitted__ask">{f.label}</p>
            <p className="tiny">
              We used {clock(f.usedMs)} of {clock(f.spokenMs)}.
            </p>
            <Disclosure
              summary={
                f.leftOut.length === 1
                  ? "What we left out"
                  : `What we left out · ${String(f.leftOut.length)} passages`
              }
            >
              <ul className="list fitted__left">
                {f.leftOut.map((passage, i) => (
                  <li key={i}>
                    <p>“{passage}”</p>
                    {onKeep && <Button variant="ghost" disabled={pending === true} onClick={() => onKeep(f.questionId, i)}>
                      Keep this moment
                    </Button>}
                  </li>
                ))}
              </ul>
            </Disclosure>
          </li>
        ))}
      </ul>
      <p className="tiny">
        Keeping a passage adds it back in its original place. Your film may get longer.
        You’ll see a new preview before you approve.
      </p>
    </section>
  );
});

const clock = (ms: number): string => {
  const seconds = Math.round(ms / 1000);
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, "0")}`;
};

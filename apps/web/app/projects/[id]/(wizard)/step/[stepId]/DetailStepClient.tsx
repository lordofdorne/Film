"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { submitDetail } from "../../../../../../src/server/captureActions";
import type { StepView } from "../../../../../../src/server/capture";
import { usePrefetchNext } from "../../usePrefetchNext";
import { Button, Chip, Icon, Tip } from "../../../../../../src/ui/index";
import { startNavigation, stopNavigation, useNavigate } from "../../../../../NavProgress";

/**
 * A typed answer, dressed exactly like a capture: the ask, the coaching, one
 * big input, Continue. "What do you call them?" must not feel like a form
 * after "Add a photo of the person from another time" felt like a
 * conversation.
 *
 * Enter continues, because on a phone keyboard the return key is the obvious
 * thing to press after typing a name.
 */
export const DetailStepClient = ({
  projectId,
  step,
  nextHref,
  filledBy,
}: {
  readonly projectId: string;
  readonly step: StepView;
  readonly nextHref: string;
  /**
   * What an earlier answer filled this one with. While it still says that,
   * the box opens empty with it as the hint: an answer the customer did not
   * type here must not look as if it had been typed into the wrong question.
   */
  readonly filledBy?: string;
}) => {
  const stored = step.value === null ? "" : String(step.value);
  const initial = filledBy !== undefined && stored === filledBy ? "" : stored;
  const [value, setValue] = useState(initial);
  const [pending, startTransition] = useTransition();
  const { leaving, go } = useNavigate();
  const [error, setError] = useState<string | null>(null);

  // The next screen is known; fetch it now so Continue feels instant.
  usePrefetchNext(nextHref);

  const inputType =
    step.field?.kind === "number" ? "number" : step.field?.kind === "email" ? "email" : "text";
  const autoComplete = step.field?.kind === "email" ? "email" : "off";
  const empty = value.trim() === "";

  const save = (chosen?: string) => {
    const answer = chosen ?? value;
    if (chosen !== undefined) setValue(chosen);
    // Unchanged is not a save: go on without a round trip. Nor is leaving
    // the hint as it is: the earlier answer already stands.
    if (answer === initial && (answer.trim() !== "" || filledBy !== undefined)) {
      go(nextHref);
      return;
    }
    setError(null);
    startNavigation();
    startTransition(async () => {
      // Saved and nothing to say: the action sends us on (see submitDetail).
      const result = await submitDetail(projectId, step.id, answer, nextHref);
      if (!result.ok) {
        stopNavigation();
        setError(result.error);
        return;
      }
      go(nextHref);
    });
  };

  const inputId = `detail-${step.id}`;
  /** A choice is its buttons: one tap answers and goes on. */
  const options = step.field?.kind === "choice" ? (step.field.options ?? []) : null;

  return (
    <>
      <main className="wz-body">
        <p className="eyebrow wz-eyebrow">{step.chapterTitle}</p>
        {/* The page's heading and the field's label at once: a screen reader
            lands on the question, and the input is named by it. */}
        <h1 className="wz-ask" id={`${inputId}-ask`}>
          {options === null ? <label htmlFor={inputId}>{step.ask}</label> : step.ask}
        </h1>
        {step.coaching !== undefined && <Tip>{step.coaching}</Tip>}
        {step.examples !== undefined && step.examples.length > 0 && (
          <div className="wz-examples">
            {step.examples.map((example) => (
              <Chip key={example}>{example}</Chip>
            ))}
          </div>
        )}

        {options !== null ? (
          <div className="wz-choices" role="radiogroup" aria-labelledby={`${inputId}-ask`}>
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={value === option.value}
                className="wz-choice"
                disabled={pending || leaving}
                onClick={() => { save(option.value); }}
              >
                <span className="wz-choice__label">{option.label}</span>
                {option.hint !== undefined && <span className="wz-choice__hint">{option.hint}</span>}
              </button>
            ))}
          </div>
        ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <input
            id={inputId}
            type={inputType}
            inputMode={inputType === "number" ? "numeric" : undefined}
            autoComplete={autoComplete}
            enterKeyHint="next"
            value={value}
            placeholder={filledBy}
            autoFocus
            onChange={(event) => {
              setValue(event.target.value);
            }}
            className="ui-input ui-input--xl"
          />
        </form>
        )}
        {!step.required && <p className="muted">Optional — leave it empty if you like.</p>}
        {error !== null && (
          <p className="note note--error" role="alert">
            {error}
          </p>
        )}
      </main>

      <footer className="wz-foot">
        <div className="wz-foot__row">
          <Button variant="quiet" asChild>
            <Link href={nextHref}>Skip for now</Link>
          </Button>
          {options === null && (
            <Button size="lg" onClick={() => { save(); }} pending={pending || leaving} disabled={step.required && empty}>
              {pending ? "Saving…" : "Continue"}
              {!pending && !leaving && <Icon name="forward" size={18} />}
            </Button>
          )}
        </div>
      </footer>
    </>
  );
};

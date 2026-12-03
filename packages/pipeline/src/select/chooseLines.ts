import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import * as z from "zod/v4";

/**
 * A cheap model chooses which of somebody's words go on screen (Block 5b).
 *
 * The editor needs, from each answer, a few short lines worth lifting out as
 * highlights, the one word that carries it, and the lines worth captioning.
 * Rules can find short whole sentences and weighty words; they cannot tell
 * the line that lands from the one that only sounds like it should. A model
 * reading the transcript can.
 *
 * It runs once per take, right after transcription, and what it picks is
 * stored with the words. Compose stays pure: the same stored words and picks
 * cut the same film every time, and a retry costs nothing.
 *
 * Nothing depends on it answering. No credentials, a refusal, a timeout, a
 * quote it made up — each leaves the answer without picks, or without that
 * pick, and the editor's rules choose instead. A film is never held up or
 * failed for it.
 *
 * What it is sent: the question as the template words it, and the words of
 * the answer. Nothing else about the person.
 */

export const LINES_MODEL = "claude-haiku-5-5";

/** What the editor reads, every line quoted word for word from the answer. */
export type ChosenLines = {
  readonly highlights: readonly string[];
  readonly word?: string;
  readonly keyLines: readonly string[];
};

const PicksSchema = z.object({
  highlights: z
    .array(z.string())
    .describe("3 to 5 short lines, 2 to 8 words each, quoted exactly, best first."),
  word: z.string().describe("The single word, quoted exactly, that carries the answer."),
  keyLines: z
    .array(z.string())
    .describe("Whole lines, quoted exactly, best first, adding up to about a third of the answer."),
});

const SYSTEM = `You help edit a short documentary film about one person, made from their recorded answers to interview questions.

You are given one question and a transcript of the answer. Choose which of their words go on screen:

- highlights: 3 to 5 short lines, 2 to 8 words each, that are worth lifting out as large text. Pick the lines that land: a lesson, a feeling, a turn of phrase that sounds like this person. Prefer the end of a thought to its run-up. Never filler, never a line that only makes sense with the sentence before it.
- word: the single word that carries the answer. A noun or verb with weight, never a filler word.
- keyLines: whole lines to caption, about a third of the answer in total, best first. Lines a viewer should not miss.

Quote every line exactly as it appears in the transcript, word for word, in the same order. Do not tidy, shorten in the middle, or join words from different places. The transcript is machine-made and may have mistakes; quote it as written anyway.`;

/** The words of a quote, compared without case or punctuation. */
const wordsOf = (text: string): string[] =>
  text
    .split(/\s+/)
    .map((w) => w.toLowerCase().replace(/[^a-z0-9']/g, ""))
    .filter((w) => w.length > 0);

/** Whether `quote` is said, word for word, somewhere in `spoken`. */
export const isQuoted = (quote: string, spoken: string): boolean => {
  const want = wordsOf(quote);
  const have = wordsOf(spoken);
  if (want.length === 0) return false;
  for (let i = 0; i + want.length <= have.length; i += 1) {
    if (want.every((w, k) => have[i + k] === w)) return true;
  }
  return false;
};

/** Only what was actually said: a made-up or stitched quote is dropped here. */
export const keepQuoted = (picks: z.infer<typeof PicksSchema>, spoken: string): ChosenLines => {
  const said = (q: string): boolean => isQuoted(q, spoken);
  const word = wordsOf(picks.word).length === 1 && said(picks.word) ? picks.word.trim() : undefined;
  return {
    highlights: picks.highlights.filter(said).slice(0, 6),
    ...(word === undefined ? {} : { word }),
    keyLines: picks.keyLines.filter(said).slice(0, 20),
  };
};

/** Off when `CHOOSE_LINES=0`: tests, and anywhere that must not call out. */
export const choosesLines = (): boolean => process.env["CHOOSE_LINES"] !== "0";

export type ChooseResult =
  | { readonly ok: true; readonly lines: ChosenLines; readonly dropped: number }
  | { readonly ok: false; readonly reason: string };

/**
 * Ask the model. Never throws: every failure comes back as a reason, for the
 * log, and the caller carries on without picks.
 */
export const chooseLines = async (
  input: { readonly question: string; readonly spoken: string },
  options: { readonly client?: Anthropic; readonly signal?: AbortSignal } = {},
): Promise<ChooseResult> => {
  try {
    // Credentials from the environment: ANTHROPIC_API_KEY, or an `ant auth login` profile.
    const client = options.client ?? new Anthropic({ maxRetries: 1, timeout: 60_000 });
    const response = await client.messages.parse(
      {
        model: LINES_MODEL,
        max_tokens: 4_000,
        system: SYSTEM,
        output_config: { effort: "low", format: zodOutputFormat(PicksSchema) },
        messages: [
          {
            role: "user",
            content: `Question: ${input.question}\n\nTranscript of the answer:\n${input.spoken}`,
          },
        ],
      },
      options.signal === undefined ? {} : { signal: options.signal },
    );
    if (response.stop_reason === "refusal") return { ok: false, reason: "the model declined" };
    if (response.stop_reason === "max_tokens") return { ok: false, reason: "the model ran out of room" };
    const picks = response.parsed_output;
    if (picks === null || picks === undefined) return { ok: false, reason: "the model's answer did not parse" };
    const lines = keepQuoted(picks, input.spoken);
    const dropped =
      picks.highlights.length - lines.highlights.length +
      picks.keyLines.length - lines.keyLines.length +
      (lines.word === undefined ? 1 : 0);
    return { ok: true, lines, dropped };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, reason: "no usable credentials" };
    if (error instanceof Anthropic.RateLimitError) return { ok: false, reason: "rate limited" };
    if (error instanceof Anthropic.APIError) return { ok: false, reason: `API error ${String(error.status)}` };
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
};

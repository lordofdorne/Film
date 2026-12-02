import type { TimedWord } from "./material.js";
import { normalise } from "./toolkit.js";

/**
 * Where the asker's question ends and the answer begins, in a take somebody
 * else asked.
 *
 * When someone asks the questions, the reference lets you hear them: the film
 * is a conversation (spec §12.3). On one phone the ask is in the same take,
 * just before the answer, in the asker's voice. Nothing tells us which voice
 * is which, but we know what they were asked to say, so we look for it: the
 * first few words of the take that cover most of the question's own words.
 *
 * Deliberately cautious. People paraphrase ("so, what's the biggest thing
 * you've learned?"), so it needs most of the question's meaningful words, not
 * all of them; but if the start of the take does not sound like the question,
 * nothing is returned and the film shows the question on screen instead,
 * which is never wrong.
 */
export type Ask = {
  /** The asker's words, in take time. */
  readonly words: readonly TimedWord[];
  readonly endMs: number;
  /** Where the answer's first word starts. */
  readonly answerStartMs: number;
};

const STOP = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "is", "are", "was", "were", "be",
  "you", "your", "yours", "do", "did", "does", "what", "how", "who", "that", "this", "it", "i", "me",
  "my", "we", "us", "if", "about", "would", "could", "can", "so", "there", "have", "has", "had",
]);

/** A question's meaningful words: no names to fill in, no little words. */
const contentWords = (text: string): string[] =>
  text
    .replace(/\{[^}]*\}/g, " ")
    .split(/\s+/)
    .map(normalise)
    .filter((w) => w.length > 1 && !STOP.has(w));

/** Of the question's meaningful words, how many must be heard. */
const MATCH_SHARE = 0.6;
/** The ask must start this early in the take. */
const ASK_STARTS_BY_MS = 4_000;
/** A pause this long after a word ends the ask, if no question mark does. */
const END_PAUSE_MS = 400;

export const findAsk = (words: readonly TimedWord[], question: string): Ask | undefined => {
  const wanted = new Set(contentWords(question));
  const first = words[0];
  if (wanted.size === 0 || first === undefined || first.startMs > ASK_STARTS_BY_MS) return undefined;

  // The ask is no longer than the question with room for a preamble.
  const window = words.slice(0, wanted.size * 2 + 8);
  const heard = new Set<string>();
  let matchedAt: number | undefined;
  for (let i = 0; i < window.length; i += 1) {
    const w = normalise(window[i]?.text ?? "");
    if (wanted.has(w)) heard.add(w);
    if (heard.size >= Math.ceil(wanted.size * MATCH_SHARE)) {
      matchedAt = i;
      break;
    }
  }
  if (matchedAt === undefined) return undefined;

  // Run on to the end of the asker's sentence: a question mark, or a pause.
  let end = matchedAt;
  for (let i = matchedAt; i < words.length - 1; i += 1) {
    const w = words[i];
    const next = words[i + 1];
    if (w === undefined || next === undefined) break;
    end = i;
    if (/\?["'”’)]*$/.test(w.text) || next.startMs - w.endMs >= END_PAUSE_MS) break;
    if (i - matchedAt > 8) return undefined; // still talking: not a question we recognise
  }
  const last = words[end];
  const answerFirst = words[end + 1];
  // A question with nothing after it is not an ask and an answer.
  if (last === undefined || answerFirst === undefined) return undefined;
  return { words: words.slice(0, end + 1), endMs: last.endMs, answerStartMs: answerFirst.startMs };
};

import type { Template } from "../types.js";
import { LIFE_ADVICE_V1 } from "./v1.js";

/**
 * life-advice@2 — the reference film's shape (docs/reference/life-advice-reference.md).
 *
 * One identity take, four questions and a bonus, where v1 had ten takes: the
 * reference lets each answer run 20-60 s and gives the family answer over a
 * quarter of the film. The opening is a candid clip with its own sound, not
 * a cold open; b-roll is many short pieces of one family gathering; the
 * ending is the keepsake handed over, the group photo, the keepsake on black,
 * the end title, a bonus question and a dedication after a black pause.
 *
 * Its capture (Block 6) holds the person's hand the way an interviewer would:
 * a setup check that teaches the look before the first question, follow-ups
 * on screen when an answer stalls, a review straight after each take, clips
 * that are long enough to cut, and a film length predicted from what was
 * actually said. Projects on v1 are untouched; a version used by a project is
 * never changed.
 */
const v1 = LIFE_ADVICE_V1;
const question = (id: string) => {
  const q = v1.questions.find((x) => x.id === id);
  if (q === undefined) throw new Error(`life-advice@1 has no question "${id}"`);
  return q;
};

const config: Template = {
  ...v1,
  version: 2,
  editor: "life-advice-2",
  /**
   * Everything that is not an answer: the candid open, the titles, the
   * photographs, the keepsake and the ending, and the question cards. Measured
   * on the conformance film: 203 s with 148 s of shaped speech.
   */
  filmLength: { fixedSeconds: 55 },
  pitch: {
    summary:
      "Someone you love answers four questions about what life has taught them. " +
      "We cut their answers together with a family gathering, a photograph from " +
      "their youth and the moment you hand them a keepsake. The more they say, " +
      "the longer it runs, up to about four minutes.",
    bestFor: "A grandparent, a parent, a mentor — anyone whose voice you want to keep",
    youWillNeed: [
      "The person, and about half an hour together",
      "A phone on a stand, in a lamplit room",
      "A photograph of them young, and a family photo",
      "A gathering to film, and a keepsake to give them",
    ],
  },

  structure: [
    "candid-open",
    "main-title",
    "identity",
    "longevity",
    "greatest-lesson",
    "advice-for-younger-people",
    "relationships",
    "keepsake",
    "group-photo",
    "callback",
    "end-title",
    "optional-bonus",
    "dedication",
  ],

  beatSources: {
    "candid-open": { kind: "slot", slotId: "video_candid" },
    "main-title": { kind: "title", textKey: "mainTitle" },
    identity: { kind: "question", questionId: "identity" },
    longevity: { kind: "question", questionId: "longevity" },
    "greatest-lesson": { kind: "question", questionId: "greatest_lesson" },
    "advice-for-younger-people": { kind: "question", questionId: "advice_for_young_people" },
    relationships: { kind: "question", questionId: "meaning_of_group" },
    keepsake: { kind: "slot", slotId: "keepsake", fallbackSlotId: "photo_group" },
    "group-photo": { kind: "slot", slotId: "photo_group" },
    callback: { kind: "slot", slotId: "keepsake", fallbackSlotId: "photo_group" },
    "end-title": { kind: "title", textKey: "endTitle" },
    "optional-bonus": { kind: "question", questionId: "bonus_interviewer", optional: true },
    dedication: { kind: "title", textKey: "closing" },
  },

  /**
   * Shares from the reference's runtime budget (§2): identity about 16 s with
   * its photo, the questions 23, 24, 31 and 61 s with their asks. Answers
   * shorter than their share are left alone.
   */
  questions: [
    {
      id: "identity",
      order: 1,
      text: "Tell me your name, how old you are, and the year you were born.",
      narrativeRole: "introduction",
      required: true,
      estimatedSeconds: 60,
      take: { goodFrom: 8, goodTo: 30, max: 45 },
      shareSeconds: 15,
      guidance: {
        coaching:
          "One take, in whole sentences: \"My name is Ada Lovelace, I'm 94, and I " +
          "was born in 1931.\" Any nickname or other name too.",
      },
    },
    {
      ...question("longevity"),
      order: 2,
      take: { goodFrom: 20, goodTo: 60, max: 150 },
      shareSeconds: 24,
      followUps: ["What does a good day look like for you?", "Who taught you that?", "What would you tell yourself at forty?"],
    },
    {
      ...question("greatest_lesson"),
      order: 3,
      take: { goodFrom: 20, goodTo: 60, max: 150 },
      shareSeconds: 24,
      followUps: ["When did you learn that?", "Can you tell me about that time?", "Was it hard to learn?"],
    },
    {
      ...question("advice_for_young_people"),
      order: 4,
      take: { goodFrom: 20, goodTo: 60, max: 150 },
      shareSeconds: 30,
      followUps: ["What do you wish someone had told you?", "What should they stop worrying about?", "What matters more than they think?"],
    },
    {
      ...question("meaning_of_group"),
      order: 5,
      take: { goodFrom: 30, goodTo: 90, max: 180 },
      shareSeconds: 58,
      followUps: [
        "What's your favourite memory of all of us together?",
        "What do you hope we carry on?",
        "Is there anything you want to say to us?",
      ],
    },
    {
      ...question("bonus_interviewer"),
      order: 6,
      // Capture never asks who is making the film, so this is what most films show.
      textWithoutDetails: "What do you think of the person making this film?",
      take: { goodFrom: 3, goodTo: 20, max: 60 },
      shareSeconds: 6,
    },
  ],

  photoSlots: v1.photoSlots.filter((s) => s.id === "photo_early" || s.id === "photo_group"),

  videoSlots: [
    {
      id: "video_candid",
      label: "Settling in",
      required: true,
      estimatedSeconds: 60,
      take: { goodFrom: 10, goodTo: 30, max: 45, atLeast: 6 },
      guidance: {
        ask: "Film them sitting down, before the first question",
        coaching:
          "Press record and let it run while they get comfortable. The chat, the " +
          "fussing, the laugh — this is what the film opens on, sound and all.",
      },
    },
    {
      id: "video_family",
      label: "A family gathering",
      required: true,
      estimatedSeconds: 180,
      take: { goodFrom: 30, goodTo: 90, max: 180, atLeast: 10 },
      guidance: {
        ask: "Film them with their family",
        coaching:
          "A minute or so of a real gathering, phone held still. The film cuts it " +
          "into short moments under the answers, so keep filming between the good bits.",
      },
    },
    {
      id: "video_family_more",
      label: "Another family moment",
      required: false,
      estimatedSeconds: 120,
      take: { goodFrom: 20, goodTo: 60, max: 120, atLeast: 6 },
      guidance: {
        ask: "Film another moment with family, another day if you like",
        coaching: "More moments give the film more to choose from.",
      },
    },
  ],

  optionalSlots: [
    {
      id: "keepsake",
      label: "Giving them a keepsake",
      required: false,
      estimatedSeconds: 60,
      take: { goodFrom: 8, goodTo: 30, max: 45, atLeast: 4 },
      accepts: ["photo", "video"],
      guidance: {
        ask: "Film the keepsake being handed to them",
        coaching:
          "Hand it over on camera and let them hold it up. Sound on: whatever they " +
          "say is part of the ending.",
      },
    },
  ],

  /**
   * v1's details, and one more: whether somebody asks the questions out loud.
   * The film hears the ask when they do (rule 6) and puts the question on
   * screen when the person films alone, so it is asked before the first take.
   */
  details: [
    ...v1.details,
    {
      id: "interviewer",
      kind: "choice",
      target: "project",
      required: true,
      estimatedSeconds: 10,
      options: [
        {
          value: "asking",
          label: "Someone asks them, out loud",
          hint: "Best: your voice asking is part of the film",
        },
        { value: "alone", label: "They answer on their own", hint: "The questions go on screen instead" },
      ],
      guidance: {
        ask: "Will someone ask the questions?",
        coaching:
          "Sit just beside the phone and ask each question out loud, as you would " +
          "over tea. They look at you, not into the lens, and the film keeps your " +
          "voice asking.",
      },
    },
  ],

  capture: {
    chapters: [
      v1.capture.chapters[0] ?? { id: "details", title: "The film", prepare: [], blurb: "", steps: [] },
      {
        id: "story",
        title: "Their story",
        prepare: ["Time to talk, without rushing", "Earbuds out, and the same seat for every question"],
        blurb: "Settling in, then one identity take and four questions, and a bonus.",
        setup: {
          look: [
            "Lamps on, and the room's own light: no window behind them",
            "The phone propped or on a stand, sideways, never held",
            "Wide enough to see the chair and a little of the room",
            "Their eyes on the outline's line, a little space above their head",
            "They look at whoever is asking, just beside the lens",
          ],
          testLine: "Say your name and what you had for breakfast.",
        },
        steps: [
          { kind: "detail", fieldId: "interviewer" },
          { kind: "slot", slotId: "video_candid" },
          { kind: "question", questionId: "identity" },
          { kind: "question", questionId: "longevity" },
          { kind: "question", questionId: "greatest_lesson" },
          { kind: "question", questionId: "advice_for_young_people" },
          { kind: "question", questionId: "meaning_of_group" },
          { kind: "question", questionId: "bonus_interviewer" },
        ],
      },
      {
        id: "photographs",
        title: "Photographs",
        prepare: ["Old albums, or photos on your phone"],
        blurb: "A photograph of them young, and a family photo.",
        steps: [
          { kind: "slot", slotId: "photo_early" },
          { kind: "slot", slotId: "photo_group" },
        ],
      },
      {
        id: "moments",
        title: "Moments",
        prepare: ["A family gathering", "A keepsake to give them"],
        blurb: "The family together, and the keepsake being handed over.",
        steps: [
          { kind: "slot", slotId: "video_family" },
          { kind: "slot", slotId: "video_family_more" },
          { kind: "slot", slotId: "keepsake" },
        ],
      },
    ],
  },

  text: {
    titleNoun: "wisdom",
    keys: {
      ...v1.text.keys,
      identityName: "{{subjectName}}",
      identityAge: "{{age}} years old",
      bonusCard: "plus a bonus question",
    },
    fallbacks: v1.text.fallbacks,
  },

  editing: {
    ...v1.editing,
    /** The candid open runs about 9 s (rule 2), not v1's few seconds. */
    openingContextMs: { min: 6_000, max: 9_000 },
    /** B-roll inserts are short pieces of the gathering, 2.2-4 s (rule 9). */
    brollMs: { min: 2_200, max: 4_000 },
    photoHoldMs: { min: 3_000, max: 4_300 },
    /** How many inserts each answer gets; the family answer most (rule 9: 8-12, 6 of 11 in it). */
    brollPerQuestion: { longevity: 1, greatest_lesson: 2, advice_for_young_people: 2, meaning_of_group: 5 },
    /** How each question appears (rule 4): at most two cards on full black. */
    questionTreatment: {
      longevity: "over",
      greatest_lesson: "card",
      advice_for_young_people: "over",
      meaning_of_group: "dip",
      bonus_interviewer: "bonusCard",
    },
    /** One treatment each, in this order through the film (rule 7). */
    highlightOrder: ["build", "sideBar", "sideBarLetters", "capsBand", "word"],
    /** Which answers carry a highlight, in film order. */
    highlightQuestions: ["longevity", "longevity", "greatest_lesson", "meaning_of_group", "meaning_of_group"],
    /** Captions on about a third of each answer (rule 8). */
    captionShare: 0.33,
    adaptiveSpeechMs: { lean: 60_000, rich: 150_000 },
  },

  conformance: {
    ...v1.conformance,
    requiredPhotoSlotIds: ["photo_early", "photo_group"],
    requiredVideoSlotIds: ["video_candid", "video_family"],
  },

  styling: { ...v1.styling, captionPolicy: "key-lines" },
  /**
   * The reference's bed (spec §7): a steady one, about 10 dB under the voice
   * while somebody talks and 5-8 dB under it over the end titles, with no
   * swells. Offsets from the bed's normalised -20 LUFS, as in v1.
   *
   * v1's -6 / -12 measured, on the first v2 film made through the app, 12 dB
   * under the voice on its own and about 24 dB under it during an answer —
   * there, but not heard. -1 / -4 puts it at about 7 and 11.
   */
  audioDefaults: { ...v1.audioDefaults, musicGainDb: -1, duckDb: -4 },
};

export const LIFE_ADVICE_V2: Template = Object.freeze(config);

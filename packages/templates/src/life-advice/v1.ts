import type { Template } from "../types.js";

/**
 * life-advice@1 — a short legacy interview film centred on a person sharing
 * memories, relationships, values, humour and advice. Intimate, warm,
 * reflective, lightly humorous, personal. Never corporate.
 *
 * This object is immutable configuration. A version already used by a project
 * is NEVER mutated — changes ship as life-advice@2.
 */
const config: Template = {
  id: "life-advice",
  version: 1,
  displayName: "Life Advice",
  editor: "life-advice",
  pitch: {
    summary:
      "Someone you love answers ten questions about what life has taught them. " +
      "We cut their answers together with photographs and short clips into a " +
      "four-minute film.",
    bestFor: "A grandparent, a parent, a mentor — anyone whose voice you want to keep",
    youWillNeed: [
      "The person, and about twenty minutes together",
      "A phone or laptop with a camera",
      "Three photographs from different times in their life",
    ],
  },

  formatIds: ["landscape-classic"],
  defaultFormatId: "landscape-classic",
  targetDurationMs: { min: 210_000, max: 230_000 },

  structure: [
    "opening-context",
    "cold-open",
    "main-title",
    "identity",
    "longevity",
    "greatest-lesson",
    "advice-for-younger-people",
    "relationships",
    "love",
    "closing-message",
    "keepsake-or-group-photo",
    "end-title",
    "optional-bonus",
    "dedication",
  ],

  /**
   * Every beat maps to exactly one question. `range: 2` marks a second, later
   * excerpt of an answer already used earlier; it appears once, for the
   * cold-open device, so no line is heard twice.
   */
  beatSources: {
    "opening-context": { kind: "slot", slotId: "video_personality" },
    "cold-open": { kind: "question", questionId: "greatest_lesson", range: 1 },
    "main-title": { kind: "title", textKey: "mainTitle" },
    identity: {
      kind: "questions",
      questionIds: ["identity_name", "identity_age", "identity_birth_year"],
    },
    longevity: { kind: "question", questionId: "longevity" },
    "greatest-lesson": { kind: "question", questionId: "greatest_lesson", range: 2 },
    "advice-for-younger-people": { kind: "question", questionId: "advice_for_young_people" },
    relationships: { kind: "question", questionId: "meaning_of_group" },
    love: { kind: "question", questionId: "love_lesson" },
    "closing-message": { kind: "question", questionId: "closing_message" },
    "keepsake-or-group-photo": {
      kind: "slot",
      slotId: "keepsake",
      fallbackSlotId: "photo_group",
    },
    "end-title": { kind: "title", textKey: "endTitle" },
    "optional-bonus": { kind: "question", questionId: "bonus_interviewer", optional: true },
    dedication: { kind: "title", textKey: "closing" },
  },

  /**
   * Fixed sequence. Changing these after launch requires a new template
   * version. Nine required + one optional means the customer records ten
   * takes, which is the strongest argument for save-and-resume in capture.
   */
  /**
   * `take` on each question and clip is how long a good recording is: the
   * recording screen draws it as a timer, says "good length — stop whenever
   * you're ready" inside it, and stops by itself at `max`. Proposed
   * 2026-10-12 from each step's own coaching, for the owner to adjust:
   *   - identity answers are one sentence: 3–20 s, stop at 30;
   *   - an ordinary answer: 30–90 s, stop at 2:30;
   *   - the greatest lesson opens and closes the film: 45 s–2 min, stop at 3;
   *   - a clip is "ten quiet seconds": 8–20 s, stop at 30.
   * Capture-only: nothing in compose reads it, so changing it re-cuts no film.
   *
   * `shareSeconds` is the other end: the most of the FILM each answer gets,
   * agreed with the owner on 2026-10-12 — the three identity answers about
   * 15 s together, the greatest lesson 45 s (the cold open counts against
   * it), the closing message 30 s, every other answer 22 s. With titles and
   * cards that lands inside `targetDurationMs`. An answer over its share is
   * shaped to fit. A film's compose hash does not include template content,
   * so changing a share must come with a bump of the life-advice editor's
   * version (`@film/editors`), or films already cut keep the old shape.
   */
  questions: [
    {
      id: "identity_name",
      order: 1,
      text: "What is your name?",
      narrativeRole: "introduction",
      required: true,
      estimatedSeconds: 60,
      take: { goodFrom: 3, goodTo: 20, max: 30 },
      shareSeconds: 5,
      guidance: {
        coaching:
          "Ask for the whole sentence — \"My name is Ada Lovelace\" — rather than " +
          "just the name. It has to stand on its own in the film.",
      },
    },
    {
      id: "identity_age",
      order: 2,
      text: "How old are you?",
      narrativeRole: "introduction",
      required: true,
      estimatedSeconds: 60,
      take: { goodFrom: 3, goodTo: 20, max: 30 },
      shareSeconds: 5,
      guidance: {
        coaching:
          "A full sentence again: \"I'm 94.\" The film's title is built from this " +
          "number, so it is worth hearing it said out loud.",
      },
    },
    {
      id: "identity_birth_year",
      order: 3,
      text: "What year were you born?",
      narrativeRole: "introduction",
      required: true,
      estimatedSeconds: 60,
      take: { goodFrom: 3, goodTo: 20, max: 30 },
      shareSeconds: 5,
      guidance: {
        coaching:
          "Let them add where, if they want to. The place a life started is " +
          "usually the first thing that makes a stranger lean in.",
      },
    },
    {
      id: "longevity",
      order: 4,
      // The 100+ variant only fires when it is true of the subject. Most
      // subjects will not be centenarians.
      text: {
        default: "What is the secret to living a long life?",
        variants: [
          { when: "subject.age >= 100", text: "What is the secret to living past 100?" },
        ],
      },
      narrativeRole: "personality",
      required: true,
      estimatedSeconds: 90,
      take: { goodFrom: 30, goodTo: 90, max: 150 },
      shareSeconds: 22,
      guidance: {
        coaching:
          "This one is usually answered with a joke first. Let the joke land, " +
          "then wait — the real answer tends to arrive straight after it.",
      },
    },
    {
      id: "greatest_lesson",
      order: 5,
      text: "What is the greatest lesson life has taught you?",
      narrativeRole: "wisdom",
      required: true,
      estimatedSeconds: 120,
      take: { goodFrom: 45, goodTo: 120, max: 180 },
      shareSeconds: 45,
      guidance: {
        coaching:
          "The most important answer in the film — it opens it and it closes " +
          "it. Ask, then say nothing at all. The pause before someone answers " +
          "this is where the good version comes from.",
      },
    },
    {
      id: "advice_for_young_people",
      order: 6,
      text: "What advice would you give to younger people?",
      narrativeRole: "wisdom",
      required: true,
      estimatedSeconds: 90,
      take: { goodFrom: 30, goodTo: 90, max: 150 },
      shareSeconds: 22,
      guidance: {
        coaching:
          "If it comes out general — \"work hard\" — ask who they would say it " +
          "to. Advice aimed at one person is worth more than advice aimed at " +
          "everyone.",
      },
    },
    {
      id: "meaning_of_group",
      order: 7,
      text: "What does this family or group mean to you?",
      narrativeRole: "relationships",
      required: true,
      estimatedSeconds: 90,
      take: { goodFrom: 30, goodTo: 90, max: 150 },
      shareSeconds: 22,
      guidance: {
        coaching:
          "Name the group out loud when you ask — the family, the team, the " +
          "congregation. A specific question gets a specific answer.",
      },
    },
    {
      id: "love_lesson",
      order: 8,
      // Deliberately does not presume a spouse: works for a subject who never
      // married or outlived a partner, and asks for a lesson not a definition.
      text: "What have you learned about love?",
      narrativeRole: "love",
      required: true,
      estimatedSeconds: 90,
      take: { goodFrom: 30, goodTo: 90, max: 150 },
      shareSeconds: 22,
      guidance: {
        coaching:
          "Learned, not defined. If they start describing what love is, ask " +
          "when they found that out.",
      },
    },
    {
      id: "closing_message",
      order: 9,
      // Presupposes an answer — "is there anything…" invites "not really" —
      // and produces direct address to camera, which a closing message needs.
      text: "What would you like to say to whoever watches this?",
      narrativeRole: "closing",
      required: true,
      estimatedSeconds: 90,
      take: { goodFrom: 30, goodTo: 90, max: 150 },
      shareSeconds: 30,
      guidance: {
        coaching:
          "Ask them to look straight down the lens for this one, and to talk " +
          "to whoever is watching in twenty years. It is the last thing anyone " +
          "hears in the film.",
      },
    },
    {
      id: "bonus_interviewer",
      order: 10,
      text: "What do you think of {{interviewerName}}, your {{interviewerRelationship}}?",
      narrativeRole: "bonus",
      required: false,
      estimatedSeconds: 90,
      take: { goodFrom: 30, goodTo: 90, max: 150 },
      shareSeconds: 22,
      guidance: {
        ask: "Ask them what they think of you",
        coaching:
          "Optional, and usually the funniest thing in the film. Ask it as " +
          "yourself, not as an interviewer.",
      },
    },
  ],

  questionPrompt: {
    defaultMode: "live-interviewer",
    supportedModes: ["live-interviewer", "recorded-interviewer", "text-only"],
    answerGapMs: 200,
    /**
     * 1.8 to 3.4 seconds. The shortest is "What have you learned about love?"
     * and the longest "What would you like to say to whoever watches this?";
     * both should be read without hurry and neither should outstay itself.
     */
    cardMs: { min: 1_800, max: 3_400 },
    omitCardForRoles: ["introduction"],
  },

  photoSlots: [
    {
      id: "photo_early",
      label: "An earlier photo",
      required: true,
      estimatedSeconds: 60,
      guidance: {
        ask: "Add a photo of the person from another time",
        coaching:
          "Younger, or just years ago. Seeing them at a different age is what " +
          "makes the film feel like a life rather than an interview. A phone " +
          "photo of an old print works — lay it flat, no flash.",
        examples: ["A wedding photo", "Them in their twenties", "Holding a baby"],
      },
    },
    {
      id: "photo_personality",
      label: "A photo that shows their personality",
      required: true,
      estimatedSeconds: 60,
      guidance: {
        ask: "Add a photo that is unmistakably them",
        coaching:
          "Not the tidy portrait — the one where they are doing the thing they " +
          "are known for, or pulling the face everybody imitates.",
        examples: ["Mid-laugh", "In the garden", "Wearing the hat"],
      },
    },
    // "Group" may mean family, friends, coworkers, teammates, a congregation,
    // a club, or another important community.
    {
      id: "photo_group",
      label: "A meaningful group photo",
      required: true,
      estimatedSeconds: 60,
      guidance: {
        ask: "Add a photo of them with their people",
        coaching:
          "Family, friends, a team, a congregation — whoever the group is that " +
          "the earlier answer was about. Everyone in frame is better than " +
          "everyone in focus.",
        examples: ["A christmas table", "The whole team", "Four generations"],
      },
    },
  ],

  videoSlots: [
    {
      id: "video_environment",
      label: "A place or detail connected to them",
      required: false,
      estimatedSeconds: 60,
      take: { goodFrom: 8, goodTo: 20, max: 30 },
      guidance: {
        ask: "Film somewhere that belongs to them",
        coaching:
          "Ten quiet seconds, no talking, phone held still and level. Their " +
          "kitchen, the workshop, the view from the chair they always sit in.",
        examples: ["The kettle going", "Hands on a workbench", "The garden gate"],
      },
    },
    {
      id: "video_group",
      label: "A group moment",
      required: true,
      estimatedSeconds: 60,
      take: { goodFrom: 8, goodTo: 20, max: 30 },
      guidance: {
        ask: "Film them with other people",
        coaching:
          "Ten seconds of a room happening. Don't direct it — a table talking " +
          "over each other is worth more than everybody waving at the camera.",
      },
    },
    {
      id: "video_personality",
      label: "A candid moment",
      required: true,
      estimatedSeconds: 60,
      take: { goodFrom: 8, goodTo: 20, max: 30 },
      guidance: {
        ask: "Film them being themselves, not answering anything",
        coaching:
          "This is what the film opens on, before a word is spoken. Ten " +
          "seconds of them making tea, telling a story, laughing at someone.",
      },
    },
  ],

  optionalSlots: [
    {
      id: "keepsake",
      label: "A meaningful or funny object",
      required: false,
      estimatedSeconds: 60,
      take: { goodFrom: 8, goodTo: 20, max: 30 },
      accepts: ["photo", "video"],
      guidance: {
        ask: "Add an object that means something",
        coaching:
          "A photo or a short video, either is fine. Objects carry stories " +
          "that people are too modest to tell about themselves.",
        examples: ["A war medal", "The recipe card", "A terrible mug"],
      },
    },
  ],

  /**
   * The typed answers the film needs, worded like everything else the customer
   * reads. These are cards in the hub, not a form on the way in — "Who is this
   * film for?" sits next to "Add a photo of the person from another time", and
   * neither feels like signing up for something.
   */
  details: [
    {
      id: "subjectName",
      kind: "text",
      required: true,
      target: "subject",
      // Most people call their grandmother what everyone calls her; the one
      // who says "Nana" changes it on the optional step below.
      prefills: ["displayName"],
      estimatedSeconds: 10,
      guidance: {
        ask: "Who is this film for?",
        coaching: "Their name, the way it should appear on screen.",
        examples: ["Ada Lovelace", "Grandpa Joe"],
      },
    },
    {
      id: "displayName",
      kind: "text",
      required: false,
      target: "subject",
      estimatedSeconds: 5,
      guidance: {
        ask: "What do you call them?",
        coaching:
          "Only if it is different from their name — the film signs off with " +
          "this word.",
        examples: ["Nana", "Pops"],
      },
    },
    {
      id: "age",
      kind: "number",
      required: true,
      target: "subject",
      min: 1,
      max: 120,
      estimatedSeconds: 5,
      guidance: {
        ask: "How old are they?",
        coaching: "The film's title is built from this number.",
      },
    },
    {
      id: "relationshipLabel",
      kind: "text",
      required: false,
      target: "subject",
      estimatedSeconds: 5,
      guidance: {
        ask: "What are they to you?",
        coaching: "One word, from your side of it.",
        examples: ["Grandmother", "Dad", "Oldest friend"],
      },
    },
  ],

  /**
   * The walk-through. Four chapters, and the break between them is the point:
   * the interview needs two people in one room, the photographs and b-roll do
   * not, and nobody should be kept in a chair while someone hunts for a print.
   */
  capture: {
    chapters: [
      {
        id: "details",
        title: "The film",
        prepare: ["Two minutes"],
        blurb: "A few quick answers before the camera comes out — who this is about.",
        steps: [
          { kind: "detail", fieldId: "subjectName" },
          { kind: "detail", fieldId: "displayName" },
          { kind: "detail", fieldId: "age" },
          { kind: "detail", fieldId: "relationshipLabel" },
        ],
      },
      {
        id: "story",
        title: "Their story",
        prepare: [
          "Somewhere quiet, sitting down",
          "Light from a window in front of them, not behind",
          "The phone held sideways",
          "Time to talk, without rushing",
        ],
        blurb:
          "Ten questions, answered to camera. Landscape, somewhere quiet, and " +
          "sit them near a window rather than in front of one. You ask, they " +
          "answer — you will not be heard in the finished film.",
        steps: [
          { kind: "question", questionId: "identity_name" },
          { kind: "question", questionId: "identity_age" },
          { kind: "question", questionId: "identity_birth_year" },
          { kind: "question", questionId: "longevity" },
          { kind: "question", questionId: "greatest_lesson" },
          { kind: "question", questionId: "advice_for_young_people" },
          { kind: "question", questionId: "meaning_of_group" },
          { kind: "question", questionId: "love_lesson" },
          { kind: "question", questionId: "closing_message" },
          { kind: "question", questionId: "bonus_interviewer" },
        ],
      },
      {
        id: "photographs",
        title: "Photographs",
        prepare: [
          "Old albums, or photos on your phone",
          "A flat surface and some daylight for prints",
        ],
        blurb:
          "Three photographs. These can wait for another day — you do not need " +
          "anyone sitting with you for this part.",
        steps: [
          { kind: "slot", slotId: "photo_early" },
          { kind: "slot", slotId: "photo_personality" },
          { kind: "slot", slotId: "photo_group" },
        ],
      },
      {
        id: "moments",
        title: "Moments",
        prepare: ["The phone, and ten seconds for each"],
        blurb:
          "Short pieces of film with no talking in them, used between the " +
          "answers. Ten seconds each is plenty.",
        steps: [
          { kind: "slot", slotId: "video_personality" },
          { kind: "slot", slotId: "video_group" },
          { kind: "slot", slotId: "video_environment" },
          { kind: "slot", slotId: "keepsake" },
        ],
      },
    ],
  },

  text: {
    titleNoun: "stories",
    keys: {
      opening: "I interviewed my {{age}} year old {{relationshipLabel}}",
      mainTitle: "{{age}} years of {{titleNoun}}",
      // A literal callback of mainTitle, bookending the film.
      endTitle: "{{age}} years of {{titleNoun}}",
      closing: "love you {{displayName}}",
    },
    fallbacks: {
      opening: "I interviewed {{displayName}}, who is {{age}} years old",
    },
  },

  /** The editing grammar, as constants rather than prose in a components file. */
  editing: {
    openingContextMs: { min: 2_000, max: 5_000 },
    coldOpenMs: { min: 4_000, max: 8_000 },
    photoHoldMs: { min: 3_000, max: 5_000 },
    brollMs: { min: 2_000, max: 6_000 },
    /**
     * How much speech this kind of film is built on, and the whole reason the
     * ranges above are ranges.
     *
     * Compose used to take the minimum of every range regardless, so a film
     * made from twenty minutes of wonderful answers was cut as tightly as one
     * made from ninety seconds. These two numbers turn "how much did they
     * actually say" into how much room the pictures get: at `lean` the film is
     * brisk and every hold is its shortest, at `rich` it breathes.
     *
     * `rich` is set to what this template's own 210-230s target implies —
     * roughly three minutes of speech across ten answers. `lean` is a film
     * from somebody who answered briefly, which is a real film and not a
     * broken one.
     */
    adaptiveSpeechMs: { lean: 90_000, rich: 180_000 },
    /** Handles kept around a selected word range, where source bounds permit. */
    preRollHandleMs: 150,
    postRollHandleMs: 250,
    /**
     * The framing ladder (spec §12). 1.06 and 1.1 are the old punch-ins, kept
     * so earlier films still validate. The editor picks from the rest by what
     * the take can carry: 1.08 and 1.15 at 1080p, up to 1.25 and 1.5 at 4K.
     */
    interviewScales: [1, 1.06, 1.08, 1.1, 1.15, 1.25, 1.5],
    /**
     * A 4:3 crop of 1920x1080 is 1440x1080 — exactly the output resolution — so
     * any punch-in above 1.0 upscales. 6-10% is invisible in practice; 4K
     * capture removes the compromise entirely.
     */
    maxInterviewUpscaleRatio: 1.15,
    minSubjectVisibleBeforeInsertMs: 2_000,
    returnToSubjectBeforeAnswerEndsMs: 2_000,
    defaultTransition: { type: "cut", durationMs: 0 },
    crossfadeMs: 600, // 18 frames
    fadeMs: 800, // 24 frames
    /** All authored boundaries are multiples of this, so every cut is exact. */
    authoringGridMs: 100,
  },

  conformance: {
    maxEmphasisPerFilm: 2,
    // Rule 7: the reference has five, each 0.8-5 s.
    highlights: { max: 6, minMs: 800, maxMs: 5_000 },
    maxConsecutivePhotos: 2,
    requiredPhotoSlotIds: ["photo_early", "photo_personality", "photo_group"],
    requiredVideoSlotIds: ["video_group", "video_personality"],
  },

  audioDefaults: {
    /**
     * An offset from the bed's normalised -20 LUFS, not an absolute level.
     * Puts music roughly 6 LU under dialogue in the gaps — present without
     * competing — and roughly 18 LU under while anyone is speaking.
     *
     * Two earlier pairs (-18/-9, then -15/-12) were reported inaudible. Both
     * were tuned against a constant-amplitude tone; real music is dynamic and
     * needs the normalised baseline above to be levelled predictably.
     */
    musicGainDb: -6,
    duckDb: -12,
    duckAttackMs: 200,
    duckReleaseMs: 600,
  },

  /**
   * Restrained placeholder treatments. Swappable configuration — no component
   * reads a literal colour, size or weight. Replaced wholesale when brand
   * identity lands.
   */
  styling: {
    // A pinned font file, not a system stack: "-apple-system" renders
    // differently on macOS and in the Linux render container, which would make
    // every golden frame containing text fail.
    fontFamily: "LifeAdviceSans",
    // Every word, until the editor marks key lines (Phase 10 Block 5); the
    // renderer already draws `key-lines`.
    captionPolicy: "all-speech",
    /**
     * Type measured from the reference film (docs/reference/life-advice-reference.md
     * §5) at 1080 lines: a thin face, small, words spread wide. Titles about
     * 4.4% of the height, question cards and captions about 3%. Captions keep
     * a shadow: they sit over pictures.
     */
    caption: {
      weight: 380,
      sizeVh: 0.03,
      tracking: 0,
      fill: "#F4F1EC",
      // Captions sit over photos and b-roll for roughly a third of the film,
      // so legibility against a bright image is a correctness property.
      shadow: "0 1px 10px rgba(0,0,0,0.7)",
      maxLines: 2,
      bottomInsetVh: 0.05,
    },
    question: {
      weight: 300,
      sizeVh: 0.032,
      tracking: 0,
      fill: "#F4F1EC",
      shadow: "0 1px 12px rgba(0,0,0,0.6)",
      revealFadeMs: 0,
      // The reference's fourth question: dark for a second, up over two.
      dip: { depth: 0.9, holdMs: 1_000, fadeMs: 2_000 },
    },
    title: {
      weight: 300,
      sizeVh: 0.044,
      tracking: 0,
      fill: "#F4F1EC",
      background: "#000000",
      revealPerWordMs: 220,
      revealFadeMs: 1_250,
      // Measured: half a second of black, the first words over 1.25 s, the
      // last over 1.3 s; at the end the others leave over 0.9 s and the last
      // word lingers a little longer.
      finalWord: { revealDelayMs: 500, finalWordFadeMs: 1_300, exitMs: 2_000 },
    },
    overlay: {
      weight: 300,
      sizeVh: 0.03,
      tracking: -0.01,
      fill: "#F4F1EC",
      shadow: "0 2px 20px rgba(0,0,0,0.7)",
    },
    emphasis: {
      weight: 620,
      sizeVh: 0.062,
      tracking: -0.015,
      toneFill: {
        funny: "#F4E2B8",
        meaningful: "#F4F1EC",
        surprising: "#EBD9CE",
      },
      shadow: "0 2px 24px rgba(0,0,0,0.7)",
      riseMs: 260,
      holdScale: 1.04,
    },
    /**
     * The reference's highlights (§5, A-D): the same thin type as everything
     * else, about 2% cap height; white on black, or black on a white bar at
     * the right edge (12% of the width) or a white band across 72-82% of the
     * height whose capitals spread slowly apart over its five seconds.
     */
    highlight: {
      weight: 380,
      sizeVh: 0.027,
      tracking: 0,
      fill: "#F4F1EC",
      ink: "#111111",
      paper: "#F4F1EC",
      bar: { widthFraction: 0.12, side: "right" },
      band: { top: 0.72, bottom: 0.82, trackingFrom: 0.06, trackingTo: 0.32 },
    },
    /**
     * The reference film's look (docs/reference/life-advice-reference.md §4),
     * measured there as black 28, white 168, warmth (V−U) 25, saturation 19.5.
     *
     * Tuned 2026-12-01 on four real takes and photos from a browser-made film:
     * `white` is aimed at 182 because the darkened corners pull the measured
     * brightest tenth down to about 170-177; warmth is moved 60% of the way,
     * which keeps a lamplit room near the reference (24 → 27-30) and warms a
     * daylight clip from 4 to about 15 without turning anyone orange. Blacks
     * landed at 23-26 against the reference's 28.
     */
    // Measured: a four-word title spans 14-88% of the width, a seven-word
    // question 7-93%, a four-word dedication 19-81%.
    spread: { base: 0.4, perWord: 0.07, max: 0.86, maxWords: 9 },
    grade: {
      black: 28,
      white: 182,
      maxStretch: 1.6,
      warmth: { target: 27, strength: 0.6, maxGain: 0.12 },
      saturation: 0.9,
      vignette: 0.3,
    },
  },

  /**
   * Declared intent. These three are not commissioned yet, so they do not
   * resolve in the registry; validateTemplate reports them as pending and
   * validateEdl only resolves the single track an EDL actually names.
   */
  musicOptions: ["life-advice-track-a", "life-advice-track-b", "life-advice-track-c"],
  defaultMusicTrackId: "life-advice-track-a",
};

export const LIFE_ADVICE_V1: Template = Object.freeze(config);

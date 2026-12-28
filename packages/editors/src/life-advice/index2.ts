import type { Editor } from "../editor.js";
import { editLifeAdvice2 } from "./edit2.js";

export const LIFE_ADVICE_2_EDITOR: Editor = {
  id: "life-advice-2",
  /**
   * Bump when this editor's cut changes for the same inputs.
   *
   * 1: the reference film's shape (Phase 10, Block 5; spec §11): candid open,
   * title on black, identity, four questions, the keepsake ending, bonus,
   * dedication. Highlights and key-line captions chosen by rules.
   *
   * 2: the first real film (Phase 10, Block 8). The early photo cuts in with
   * its glow instead of flickering; the bed sits higher under the voice; a
   * question with no words to show is not put on screen.
   */
  version: 4,
  cutawaySlots: ["video_family", "video_family_more"],
  edit: editLifeAdvice2,
};

"use client";

import { Icon } from "../../../src/ui/index";
import { useCamera } from "./CaptureProvider";

/**
 * Switch camera, on a live picture. Only where there is another side to look
 * from: a laptop's one webcam gets no button. What went wrong is said by the
 * screen it sits on, and `null` clears it.
 */
export const FlipCamera = ({ onError }: { readonly onError: (message: string | null) => void }) => {
  const { canFlip, facing, flip } = useCamera();
  if (!canFlip) return null;
  return (
    <button
      type="button"
      className="vf__flip"
      aria-label={facing === "user" ? "Use the back camera" : "Use the front camera"}
      onClick={() => {
        onError(null);
        void flip().catch(() => { onError("The other camera would not open."); });
      }}
    >
      <Icon name="flip" size={22} />
    </button>
  );
};

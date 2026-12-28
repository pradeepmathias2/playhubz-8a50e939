import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { remoteKey } from "@/lib/tv-navigation";

const idleMs = 2600;

// The provider is a cross-origin frame. Its load event is the earliest
// reliable point at which we can start fading our own controls.
export function usePlayerControls(
  ready: boolean,
  chooser: RefObject<HTMLDialogElement | null>,
  switcher: RefObject<HTMLButtonElement | null>,
) {
  const [idle, setIdle] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const wake = useCallback(() => {
    clearTimeout(timer.current);
    setIdle(false);
    if (!ready || chooser.current?.open) return;
    timer.current = window.setTimeout(() => {
      if (!chooser.current?.open) setIdle(true);
    }, idleMs);
  }, [ready, chooser]);

  useEffect(() => {
    wake();
    return () => clearTimeout(timer.current);
  }, [wake]);

  useEffect(() => {
    if (!ready) return;
    function keyDown(event: KeyboardEvent) {
      if (chooser.current?.open) return;
      const key = remoteKey(event.key, event.keyCode);
      if (["Escape", "GoBack", "BrowserBack", "Backspace"].includes(key)) return;
      if (document.activeElement?.closest("[data-next-episode], [aria-label='Keep watching']"))
        return;
      wake();
      // A remote must never activate an invisible close, reload or source button.
      if (
        idle &&
        ["Select", "Enter", " ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!switcher.current?.parentElement?.contains(document.activeElement)) {
          switcher.current?.focus({ preventScroll: true });
        }
      }
    }
    window.addEventListener("keydown", keyDown, true);
    document.addEventListener("fullscreenchange", wake);
    return () => {
      window.removeEventListener("keydown", keyDown, true);
      document.removeEventListener("fullscreenchange", wake);
    };
  }, [ready, idle, wake, chooser, switcher]);

  return { hidden: ready && idle, wake };
}

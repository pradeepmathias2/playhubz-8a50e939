import { useEffect, useState } from "react";

// A blocked frame may fire load. A healthy frame may wait for a click before
// posting any events. Offer a choice without interrupting the current frame.
export function usePlayerFallback(waiting: boolean) {
  const [offer, setOffer] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const interacting = () =>
      document.activeElement?.id === "player-iframe" ||
      document.fullscreenElement?.id === "player-iframe";
    const timer = window.setTimeout(() => {
      if (!interacting()) setOffer(true);
    }, 5500);
    // Some providers play without reporting status. Never leave an overlay
    // over the film, or remove a choice while a remote user is focused on it.
    const hide = window.setTimeout(() => {
      if (!document.activeElement?.closest("[data-player-fallback-panel]")) setOffer(false);
    }, 13500);
    const checkFocus = () => {
      if (interacting()) {
        window.clearTimeout(timer);
        setOffer(false);
      }
    };
    window.addEventListener("blur", checkFocus);
    document.addEventListener("fullscreenchange", checkFocus);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(hide);
      setOffer(false);
      window.removeEventListener("blur", checkFocus);
      document.removeEventListener("fullscreenchange", checkFocus);
    };
  }, [waiting]);
  return waiting && offer;
}

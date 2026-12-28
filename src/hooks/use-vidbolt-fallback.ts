import { useEffect, useState } from "react";

// A blocked frame may fire load. A healthy frame may wait for a click before
// posting any events. Offer a choice without interrupting the current frame.
export function useVidboltFallback(waiting: boolean) {
  const [offer, setOffer] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const interacting = () =>
      document.activeElement?.id === "player-iframe" ||
      document.fullscreenElement?.id === "player-iframe";
    const timer = window.setTimeout(() => {
      if (!interacting()) setOffer(true);
    }, 5500);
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
      setOffer(false);
      window.removeEventListener("blur", checkFocus);
      document.removeEventListener("fullscreenchange", checkFocus);
    };
  }, [waiting]);
  return waiting && offer;
}

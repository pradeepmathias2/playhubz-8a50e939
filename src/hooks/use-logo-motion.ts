import { useSyncExternalStore } from "react";

const key = "playhub:logo-motion";
const event = "playhub-logo-motion-change";
let memory: boolean | undefined;

function subscribe(refresh: () => void) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener?.("change", refresh);
  window.addEventListener("storage", refresh);
  window.addEventListener(event, refresh);
  return () => {
    media.removeEventListener?.("change", refresh);
    window.removeEventListener("storage", refresh);
    window.removeEventListener(event, refresh);
  };
}

function read(): boolean | undefined {
  try {
    // Keep the viewer's animation preference across seasonal artwork changes.
    const setting = localStorage.getItem(key) ?? localStorage.getItem("playhub:falling-snow");
    if (setting !== null) return setting === "on";
  } catch {
    // A private browser may allow only the in-memory preference.
  }
  return memory ?? !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function setLogoMotion(enabled: boolean) {
  try {
    localStorage.setItem(key, enabled ? "on" : "off");
    memory = undefined;
  } catch {
    memory = enabled;
  }
  window.dispatchEvent(new Event(event));
}

export function useLogoMotion() {
  return useSyncExternalStore(subscribe, read, () => undefined);
}

import { useSyncExternalStore } from "react";

const key = "playhub:falling-snow";
const event = "playhub-snow-change";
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
    const setting = localStorage.getItem(key);
    if (setting !== null) return setting === "on";
  } catch {
    // A private browser may allow only the in-memory preference.
  }
  return memory ?? !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function setSnow(enabled: boolean) {
  try {
    localStorage.setItem(key, enabled ? "on" : "off");
    memory = undefined;
  } catch {
    memory = enabled;
  }
  window.dispatchEvent(new Event(event));
}

export function useSnow() {
  return useSyncExternalStore(subscribe, read, () => undefined);
}

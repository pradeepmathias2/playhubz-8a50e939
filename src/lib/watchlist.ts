// Watchlist saved on this device (localStorage), like Continue Watching.
import type { TmdbItem } from "./tmdb";

const KEY = "playhub:watchlist";
const EVENT = "playhub:watchlist-updated";

export function getWatchlist(): TmdbItem[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function inWatchlist(id: number, mediaType: "movie" | "tv") {
  return getWatchlist().some((i) => i.id === id && i.mediaType === mediaType);
}

export function toggleWatchlist(item: TmdbItem) {
  const list = getWatchlist();
  const exists = list.some((i) => i.id === item.id && i.mediaType === item.mediaType);
  const next = exists
    ? list.filter((i) => !(i.id === item.id && i.mediaType === item.mediaType))
    : [item, ...list];
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(EVENT));
  return !exists;
}

export function subscribeWatchlist(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

// Client-side "Continue Watching" store backed by localStorage.
// Playback happens in a cross-origin iframe, so exact position can't be read.
// We approximate progress from elapsed watch time while the player is open.

export interface WatchEntry {
  id: number;
  mediaType: "movie" | "tv";
  releaseDate?: string | null;
  title: string;
  posterPath: string | null;
  season?: number;
  episode?: number;
  progress: number; // 0-100 (approximate)
  updatedAt: number;
}

const KEY = "playhub:continue-watching";
// Read once for the whole grid. Only retain a snapshot while listening for other tabs.
const listeners = new Set<() => void>();
let snapshot: WatchEntry[] | undefined;
const MAX_ENTRIES = 20;
// Assume an average title runs ~110 minutes; cap progress at 95%.
const ASSUMED_RUNTIME_SEC = 110 * 60;
const MAX_PROGRESS = 95;

function isBrowser() {
  return typeof window !== "undefined";
}

function read(): WatchEntry[] {
  if (!listeners.size) return readStorage();
  return (snapshot ??= readStorage());
}

function readStorage(): WatchEntry[] {
  if (!isBrowser()) return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WatchEntry[]) : [];
  } catch {
    return [];
  }
}

function write(entries: WatchEntry[]) {
  if (!isBrowser()) return;
  try {
    const next = entries.slice(0, MAX_ENTRIES);
    localStorage.setItem(KEY, JSON.stringify(next));
    if (listeners.size) snapshot = next;
  } catch {
    return;
  }
  listeners.forEach((notify) => notify());
}

function keyOf(id: number, mediaType: "movie" | "tv") {
  return `${mediaType}-${id}`;
}

export function getContinueWatching(): WatchEntry[] {
  return read()
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getProgress(id: number, mediaType: "movie" | "tv"): number {
  const entry = read().find((e) => e.id === id && e.mediaType === mediaType);
  return entry?.progress ?? 0;
}

export function elapsedToProgress(elapsedSec: number): number {
  return Math.min(MAX_PROGRESS, Math.round((elapsedSec / ASSUMED_RUNTIME_SEC) * 100));
}

interface UpsertInput {
  id: number;
  mediaType: "movie" | "tv";
  releaseDate?: string | null;
  title: string;
  posterPath: string | null;
  season?: number;
  episode?: number;
  progress: number;
}

export function upsertProgress(input: UpsertInput) {
  const entries = read();
  const k = keyOf(input.id, input.mediaType);
  const existing = entries.find((e) => keyOf(e.id, e.mediaType) === k);
  const progress = Math.max(existing?.progress ?? 0, input.progress);

  const next: WatchEntry = {
    id: input.id,
    mediaType: input.mediaType,
    title: input.title,
    releaseDate: input.releaseDate ?? existing?.releaseDate,
    posterPath: input.posterPath,
    season: input.season,
    episode: input.episode,
    progress,
    updatedAt: Date.now(),
  };

  const filtered = entries.filter((e) => keyOf(e.id, e.mediaType) !== k);
  write([next, ...filtered]);
}

export function clearProgress(id: number, mediaType: "movie" | "tv") {
  const k = keyOf(id, mediaType);
  write(read().filter((e) => keyOf(e.id, e.mediaType) !== k));
}

function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== KEY) return;
  snapshot = undefined;
  listeners.forEach((notify) => notify());
}

export function subscribe(cb: () => void): () => void {
  if (!isBrowser()) return () => {};
  if (!listeners.size) window.addEventListener("storage", onStorage);
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
    if (!listeners.size) {
      window.removeEventListener("storage", onStorage);
      snapshot = undefined;
    }
  };
}

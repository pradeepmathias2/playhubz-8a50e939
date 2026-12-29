import { expect, test } from "bun:test";
import {
  clearProgress,
  getContinueWatching,
  getProgress,
  subscribe,
  upsertProgress,
  resumePosition,
  savePosition,
} from "./watch-progress";
import { embedSources, playerUrl, sandboxFor, sandbox } from "./embed";

test("autoplay and startAt are limited to verified VidBolt routes", () => {
  const [source, other] = embedSources({ mediaType: "movie", id: 1007757 });
  expect(playerUrl(source, 1800)).toBe(
    "https://vidbolt.st/movie/1007757?autoPlay=true&startAt=1800",
  );
  expect(playerUrl(source, -1)).toBe(source.url + "?autoPlay=true");
  expect(playerUrl(other, 1800)).toBe(other.url);
  const bad = { ...source, url: source.url + "?autoPlay=true" };
  expect(sandboxFor(bad)).toBe(sandbox);
  expect(playerUrl(bad, 1800)).toBe(bad.url);
});

test("poster grids share progress reads and stay in sync with playback and other tabs", () => {
  const tab = new EventTarget();
  const values = new Map<string, string>();
  let reads = 0;
  const storage = {
    getItem(key: string) {
      reads++;
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
  const previous = ["window", "localStorage"].map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
  );
  Object.defineProperty(globalThis, "window", { value: tab, configurable: true });
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  let changes = 0;
  const unsubscribe = subscribe(() => changes++);
  try {
    for (let i = 1; i <= 220; i++) expect(getProgress(i, "movie")).toBe(0);
    expect(reads).toBe(1);

    const movie = { id: 22, mediaType: "movie" as const, title: "Test", posterPath: null };
    upsertProgress({ ...movie, progress: 40 });
    upsertProgress({ ...movie, progress: 5 });
    expect(getProgress(22, "movie")).toBe(40);
    expect(getProgress(22, "tv")).toBe(0);
    expect(getContinueWatching()).toHaveLength(1);
    expect(reads).toBe(1);
    clearProgress(22, "movie");
    expect(getProgress(22, "movie")).toBe(0);

    const key = "playhub:continue-watching";
    storage.setItem(key, JSON.stringify([{ ...movie, progress: 90 }]));
    tab.dispatchEvent(Object.assign(new Event("storage"), { key }));
    expect(getProgress(22, "movie")).toBe(90);
    expect(reads).toBe(2);
    expect(changes).toBe(4);

    expect(resumePosition(movie)).toBe(0);
    const half = { time: 1800.84, duration: 3600, ended: false };
    savePosition(movie, half);
    expect(resumePosition(movie)).toBe(1800);
    expect(getProgress(22, "movie")).toBe(50);
    savePosition(movie, { ...half, time: 900 });
    expect(getProgress(22, "movie")).toBe(25);
    expect(resumePosition(movie, "other")).toBe(0);
    savePosition(movie, { ...half, time: 0 });
    expect(resumePosition(movie)).toBe(900);
    const episode = { ...movie, mediaType: "tv" as const, season: 1, episode: 2 };
    savePosition(episode, half, "viewer");
    expect(resumePosition({ ...episode, season: 2 }, "viewer")).toBe(0);
    savePosition({ ...episode, episode: 3 }, { ...half, time: 50 }, "viewer");
    expect(resumePosition(episode, "viewer")).toBe(1800);
    savePosition(movie, { ...half, ended: true });
    expect(resumePosition(movie)).toBe(0);
    clearProgress(22, "tv");
    expect(resumePosition(episode, "viewer")).toBe(0);

    unsubscribe();
    values.clear();
    expect(getProgress(22, "movie")).toBe(0);
  } finally {
    unsubscribe();
    for (const [index, key] of ["window", "localStorage"].entries()) {
      if (previous[index]) Object.defineProperty(globalThis, key, previous[index]!);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

import { expect, test } from "bun:test";
import {
  clearProgress,
  getContinueWatching,
  getProgress,
  subscribe,
  upsertProgress,
} from "./watch-progress";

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

import { test, expect } from "bun:test";
import { animeEpisode } from "./anime-map";
import { embedSources, nextServer, permissions, reportsFailure, sandbox } from "./embed";

test("Vidbolt comes first and existing room IDs stay stable", () => {
  const movies = embedSources({ mediaType: "movie", id: 550 });
  expect(movies.map((m) => m.key)).toEqual([10, 0, 1, 4, 6]);
  expect(movies.map((m) => m.name)).toEqual([
    "Vidbolt",
    "Cineverse Strange",
    "Cineverse Loki",
    "Cineverse Shuri",
    "Nxsha",
  ]);
  expect(movies.map((m) => m.url)).toEqual([
    "https://vidbolt.st/movie/550",
    "https://vidora.ac/movie/550",
    "https://peachify.net/embed/movie/550",
    "https://player.vidcine.net/embed/movie/550",
    "https://nxsha.space/embed/movie/550",
  ]);
});

test("TV retains each season and episode including specials", () => {
  const tv = embedSources({ mediaType: "tv", id: 1399, season: 2, episode: 3 });
  expect(tv.map((m) => m.url)).toEqual([
    "https://vidbolt.st/tv/1399/2/3",
    "https://vidora.ac/tv/1399/2/3",
    "https://peachify.net/embed/tv/1399/2/3",
    "https://player.vidcine.net/embed/tv/1399/2/3",
    "https://nxsha.space/embed/tv/1399/2/3",
  ]);
  expect(embedSources({ mediaType: "tv", id: 1399 }).at(-1)?.url).toEndWith("/tv/1399/1/1");
  expect(embedSources({ mediaType: "tv", id: 1399, season: 0 })[0].url).toEndWith("/1399/0/1");
});

test("Strange sub and dub use the mapped MAL episode for split seasons", () => {
  const anime = { mediaType: "tv" as const, id: 1429, season: 3, episode: 13 };
  const mapped = animeEpisode(anime);
  const list = embedSources(anime, mapped);
  expect(list.map((s) => s.key)).toEqual([10, 0, 1, 4, 6, 11, 12, 7, 8, 9]);
  expect(list[0].url).toBe("https://vidbolt.st/anime/104578/1");
  expect(list[5].url).toBe("https://vidbolt.st/tv/1429/3/13");
  expect(embedSources(anime, { anilistId: 0, malId: 38524, episode: 1 })[0].url).toBe(
    "https://vidbolt.st/anime/mal/38524/1",
  );
  expect(nextServer(list, 10)?.key).toBe(0);
  expect(mapped).toEqual({ anilistId: 104578, malId: 38524, episode: 1 });
  expect(
    embedSources(anime, mapped)
      .filter((s) => s.anime)
      .map((s) => s.url),
  ).toEqual([
    "https://vidbolt.st/anime/mal/38524/1",
    "https://vidora.ac/anime/38524/1/sub",
    "https://vidora.ac/anime/38524/1/dub",
    "https://ani.megaplay.su/ani/104578/1/sub",
  ]);
  expect(animeEpisode({ mediaType: "movie", id: 129 })?.anilistId).toBe(199);
  expect(animeEpisode({ mediaType: "tv", id: 37854, season: 2, episode: 62 })?.episode).toBe(62);
  expect(animeEpisode({ mediaType: "tv", id: 1399 })).toBeUndefined();
  expect(embedSources(anime, { anilistId: 12, episode: 2 }).map((s) => s.key)).toEqual([
    10, 0, 1, 4, 6, 11, 9,
  ]);
});

test("Anime routes never confuse a drama episode with a TMDB ID", () => {
  const drama = { mediaType: "tv" as const, id: 210733, season: 1, episode: 25 };
  expect(embedSources(drama).at(-1)).toMatchObject({
    name: "Anime",
    key: 9,
    url: "https://ani.megaplay.su/kisskh/129692",
  });
  for (const change of [
    { episode: 24 },
    { season: 2 },
    { id: 129692 },
    { mediaType: "movie" as const },
  ]) {
    expect(embedSources({ ...drama, ...change }).some((s) => s.key === 9)).toBeFalse();
  }
  const other = { ...drama, id: 1429 };
  expect(embedSources(other, { anilistId: 0, malId: 21, episode: 12 }).at(-1)?.url).toBe(
    "https://ani.megaplay.su/mal/21/12/sub",
  );
  for (const n of [0, -1, Infinity, NaN, 1.5]) {
    expect(embedSources(other, { anilistId: n, episode: 2 })).toHaveLength(5);
    expect(embedSources(other, { anilistId: 22, episode: n })).toHaveLength(5);
  }
});

test("only explicit player failures offer a different source", () => {
  expect(reportsFailure({ event: "error" })).toBeTrue();
  expect(reportsFailure('{"event":"error"}')).toBeTrue();
  for (const data of ["error", null, '{"event":"time"}', { event: "complete" }, "x".repeat(4100)]) {
    expect(reportsFailure(data)).toBeFalse();
  }
  const sources = embedSources(
    { mediaType: "tv", id: 1429 },
    { anilistId: 1, malId: 2, episode: 1 },
  );
  expect(nextServer(sources, 9)?.key).toBe(7);
  expect(nextServer(sources, 1)?.key).toBe(6);
  expect(nextServer(sources, 4)?.key).toBe(10);
  expect(nextServer([], 1)).toBeUndefined();
});

test("invalid identifiers do not reach the iframe", () => {
  for (const id of [NaN, -1, 0, Infinity, 1.5, "1?url=example" as never]) {
    expect(embedSources({ mediaType: "movie", id })).toEqual([]);
    expect(embedSources({ mediaType: "tv", id: 1, episode: id })).toEqual([]);
  }
});

test("frames cannot open popups, navigate the top, submit forms or request downloads", () => {
  expect(sandbox.split(" ")).toEqual(["allow-scripts", "allow-same-origin"]);
  for (const feature of ["microphone", "camera", "clipboard-write", "geolocation"])
    expect(permissions).toContain(feature + " 'none'");
});

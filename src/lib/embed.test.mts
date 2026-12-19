import { test, expect } from "bun:test";
import { animeEpisode } from "./anime-map";
import { embedSources, permissions, sandbox } from "./embed";

test("four sandboxed servers keep their order and room IDs", () => {
  const movies = embedSources({ mediaType: "movie", id: 550 });
  expect(movies.map((m) => m.key)).toEqual([0, 1, 4, 6]);
  expect(movies.map((m) => m.name)).toEqual([
    "Cineverse Strange",
    "Cineverse Loki",
    "Cineverse Shuri",
    "Nxsha",
  ]);
  expect(movies.map((m) => m.url)).toEqual([
    "https://vidora.ac/movie/550",
    "https://peachify.net/embed/movie/550",
    "https://player.vidcine.net/embed/movie/550?option=value",
    "https://nxsha.space/embed/movie/550",
  ]);
});

test("TV retains each season and episode including specials", () => {
  const tv = embedSources({ mediaType: "tv", id: 1399, season: 2, episode: 3 });
  expect(tv.map((m) => m.url)).toEqual([
    "https://vidora.ac/tv/1399/2/3",
    "https://peachify.net/embed/tv/1399/2/3",
    "https://player.vidcine.net/embed/tv/1399/2/3?option=value",
    "https://nxsha.space/embed/tv/1399/2/3",
  ]);
  expect(embedSources({ mediaType: "tv", id: 1399 }).at(-1)?.url).toEndWith("/tv/1399/1/1");
  expect(embedSources({ mediaType: "tv", id: 1399, season: 0 })[0].url).toEndWith("/1399/0/1");
});

test("Strange sub and dub use the mapped MAL episode for split seasons", () => {
  const anime = { mediaType: "tv" as const, id: 1429, season: 3, episode: 13 };
  const mapped = animeEpisode(anime);
  expect(embedSources(anime, mapped).map((s) => s.key)).toEqual([0, 1, 4, 6, 7, 8]);
  expect(mapped).toEqual({ anilistId: 104578, malId: 38524, episode: 1 });
  expect(
    embedSources(anime, mapped)
      .filter((s) => s.anime)
      .map((s) => s.url),
  ).toEqual(["https://vidora.ac/anime/38524/1/sub", "https://vidora.ac/anime/38524/1/dub"]);
  expect(animeEpisode({ mediaType: "movie", id: 129 })?.anilistId).toBe(199);
  expect(animeEpisode({ mediaType: "tv", id: 37854, season: 2, episode: 62 })?.episode).toBe(62);
  expect(animeEpisode({ mediaType: "tv", id: 1399 })).toBeUndefined();
  expect(embedSources(anime, { anilistId: 12, episode: 2 }).map((s) => s.key)).toEqual([
    0, 1, 4, 6,
  ]);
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

import { test, expect } from "bun:test";
import { animeEpisode } from "./anime-map";
import { embedSources, permissions, sandbox } from "./embed";

test("seven named sandbox servers start with the verified player", () => {
  const movies = embedSources({ mediaType: "movie", id: 550 });
  expect(movies.map((m) => m.name)).toEqual([
    "Cineverse Strange",
    "Cineverse Loki",
    "Cineverse Vision",
    "Cineverse Orion",
    "Cineverse Shuri",
    "Hulk",
    "Nxsha",
  ]);
  expect(movies.map((m) => m.url)).toEqual([
    "https://vidora.ac/movie/550",
    "https://peachify.net/embed/movie/550",
    "https://player.vumeto.live/embed/movie/550",
    "https://player.cinezo.live/embed/movie/550",
    "https://player.vidcine.net/embed/movie/550?option=value",
    "https://screenscape.me/embed?tmdb=550&type=movie",
    "https://nxsha.space/embed/movie/550",
  ]);
});

test("TV retains each season and episode including specials", () => {
  const tv = embedSources({ mediaType: "tv", id: 1399, season: 2, episode: 3 });
  expect(tv.map((m) => m.url)).toEqual([
    "https://vidora.ac/tv/1399/2/3",
    "https://peachify.net/embed/tv/1399/2/3",
    "https://player.vumeto.live/embed/tv/1399/2/3",
    "https://player.cinezo.live/embed/tv/1399/2/3",
    "https://player.vidcine.net/embed/tv/1399/2/3?option=value",
    "https://screenscape.me/embed?tmdb=1399&type=tv&s=2&e=3",
    "https://nxsha.space/embed/tv/1399/2/3",
  ]);
  expect(embedSources({ mediaType: "tv", id: 1399 })[6].url).toEndWith("/tv/1399/1/1");
  expect(embedSources({ mediaType: "tv", id: 1399, season: 0 })[0].url).toEndWith("/1399/0/1");
});

test("split seasons and sub/dub use their own MAL and AniList IDs", () => {
  const anime = { mediaType: "tv" as const, id: 1429, season: 3, episode: 13 };
  const mapped = animeEpisode(anime);
  expect(mapped).toEqual({ anilistId: 104578, malId: 38524, episode: 1 });
  expect(
    embedSources(anime, mapped)
      .slice(7)
      .map((s) => s.url),
  ).toEqual([
    "https://vidora.ac/anime/38524/1/sub",
    "https://vidora.ac/anime/38524/1/dub",
    "https://player.vumeto.live/embed/anime/anilist/104578/1",
    "https://player.cinezo.live/embed/anime/104578/1?dub=true",
  ]);
  expect(animeEpisode({ mediaType: "movie", id: 129 })?.anilistId).toBe(199);
  expect(animeEpisode({ mediaType: "tv", id: 37854, season: 2, episode: 62 })?.episode).toBe(62);
  expect(animeEpisode({ mediaType: "tv", id: 1399 })).toBeUndefined();
  expect(embedSources(anime, { anilistId: 12, episode: 2 }).map((s) => s.key)).toEqual([
    0, 1, 2, 3, 4, 5, 6, 9, 10,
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

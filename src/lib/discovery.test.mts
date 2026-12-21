import { describe, expect, it } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { discovery, services, marketFor } from "./services";
import { similarity, matches } from "./fuzzy";
import { cachedMatches } from "./search-cache";

describe("fast suggestions", () => {
  for (const [typed, title] of [
    ["avngers", "The Avengers"],
    ["spidre man", "Spider-Man"],
    ["Harry secrets", "Harry Potter and the Chamber of Secrets"],
    ["interstelar", "Interstellar"],
    ["raamyan", "Ramayan"],
    ["game thron", "Game of Thrones"],
    ["दंगल", "दंगल"],
    ["Amelie", "Amélie"],
  ]) {
    it(typed + " finds " + title, () =>
      expect(similarity(typed, title)).toBeGreaterThanOrEqual(0.64),
    );
  }
  it("doesn't show unrelated previous queries", () =>
    expect(similarity("dune", "The Avengers")).toBe(0));
  it("combines live and cached titles and preserves distinct series", () => {
    const client = new QueryClient();
    const movie = {
      overview: "",
      posterPath: null,
      backdropPath: null,
      voteAverage: 0,
      releaseDate: null,
      genreIds: [],
      title: "Interstellar",
      mediaType: "movie" as const,
      id: 82,
    };
    const tv = { ...movie, mediaType: "tv" as const };
    client.setQueryData(["popular"], [movie, tv]);
    client.setQueryData(["profile-stats"], [{ ...movie, title: "Private" }]);
    expect(cachedMatches(client, "interstelar", [movie]).filter((i) => i.id === 82)).toEqual([
      movie,
      tv,
    ]);
    expect(cachedMatches(client, "private").some((i) => i.title === "Private")).toBe(false);
    expect(matches("Int", [movie, movie], 6)).toEqual([movie]);
  });
});
describe("subscription filters", () => {
  it("uses correct market, release date, media and pagination", () => {
    for (const s of services) {
      const region = marketFor(s);
      expect(discovery(s.slug, region, "movie", 2, "2026-01-01")).toMatchObject({
        watch_region: region,
        with_watch_providers: s.ids[region],
        with_watch_monetization_types: "flatrate",
        page: 2,
        "primary_release_date.lte": "2026-01-01",
      });
      expect(discovery(s.slug, region, "tv", 1, "2026-01-01")).toHaveProperty([
        "first_air_date.lte",
      ]);
    }
  });
  it("keeps Prime Video regional and rejects invalid combinations", () => {
    expect(discovery("prime-video", "US", "tv", 1, "today").with_watch_providers).toBe(9);
    expect(discovery("prime-video", "IN", "tv", 1, "today").with_watch_providers).toBe(119);
    expect(() => discovery("amc-plus", "IN", "tv", 1, "today")).toThrow();
    expect(() => discovery("unknown", "US", "movie", 1, "today")).toThrow();
  });
});

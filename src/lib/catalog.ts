import { UNIVERSES } from "./universes";
import type { TmdbDetails, TmdbItem } from "./tmdb";

// The same release-ordered snapshots used by the universe pages are also
// available when the live service has no key, times out or rate-limits us.
const collections = UNIVERSES.map((universe) =>
  universe.groups.flatMap((group) =>
    group.items.map((item): TmdbItem => ({ ...item, overview: "", genreIds: [] })),
  ),
);
export const library = collections.flat();
export const highlights = collections.flatMap((items) =>
  items
    .filter((item) => item.backdropPath && item.posterPath)
    .sort((a, b) => b.voteAverage - a.voteAverage)
    .slice(0, 1),
);

export function previewDetails(item: TmdbItem): TmdbDetails {
  return {
    ...item,
    genres: [],
    cast: [],
    similar: [],
    seasons: [],
    runtime: null,
    tagline: null,
    director: null,
    trailerKey: null,
    numberOfSeasons: null,
  };
}

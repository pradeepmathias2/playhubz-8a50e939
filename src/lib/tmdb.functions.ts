import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { TmdbItem, TmdbDetails, TmdbEpisode } from "./tmdb";

const BASE = "https://api.themoviedb.org/3";

function authFetch(path: string, params: Record<string, string | number> = {}) {
  const key = process.env.TMDB_API_KEY;
  if (!key) throw new Error("TMDB_API_KEY is not configured");

  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const headers: Record<string, string> = { accept: "application/json" };
  // Support both v4 read tokens (JWT) and v3 api keys.
  if (key.startsWith("ey")) {
    headers.Authorization = `Bearer ${key}`;
  } else {
    url.searchParams.set("api_key", key);
  }

  return fetch(url.toString(), { headers }).then(async (r) => {
    if (!r.ok) throw new Error(`TMDB request failed: ${r.status}`);
    return r.json();
  });
}

type RawItem = {
  id: number;
  title?: string;
  name?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average: number;
  media_type?: string;
  genre_ids?: number[];
};

function mapItem(raw: RawItem, fallbackType: "movie" | "tv" = "movie"): TmdbItem {
  const mediaType = (raw.media_type === "tv" ? "tv" : raw.media_type === "movie" ? "movie" : fallbackType) as
    | "movie"
    | "tv";
  return {
    id: raw.id,
    title: raw.title || raw.name || "Untitled",
    overview: raw.overview || "",
    posterPath: raw.poster_path,
    backdropPath: raw.backdrop_path,
    releaseDate: raw.release_date || raw.first_air_date || null,
    voteAverage: raw.vote_average || 0,
    mediaType,
    genreIds: raw.genre_ids || [],
  };
}

function mapList(results: RawItem[] = [], fallbackType: "movie" | "tv" = "movie"): TmdbItem[] {
  return results
    .filter((r) => r.poster_path || r.backdrop_path)
    .map((r) => mapItem(r, fallbackType));
}

export const getTrending = createServerFn({ method: "GET" }).handler(async () => {
  const data = await authFetch("/trending/all/week");
  return mapList(data.results);
});

export const getPopular = createServerFn({ method: "GET" }).handler(async () => {
  const data = await authFetch("/movie/popular");
  return mapList(data.results, "movie");
});

export const getTopRated = createServerFn({ method: "GET" }).handler(async () => {
  const data = await authFetch("/movie/top_rated");
  return mapList(data.results, "movie");
});

export const getNowPlaying = createServerFn({ method: "GET" }).handler(async () => {
  const data = await authFetch("/movie/now_playing");
  return mapList(data.results, "movie");
});

export const getBollywood = createServerFn({ method: "GET" }).handler(async () => {
  const res = await authFetch("/discover/movie", {
    with_original_language: "hi",
    sort_by: "popularity.desc",
    region: "IN",
  });
  return mapList(res.results, "movie");
});

export const getByGenre = createServerFn({ method: "GET" })
  .inputValidator((input: { genreId: number }) => z.object({ genreId: z.number() }).parse(input))
  .handler(async ({ data }) => {
    const res = await authFetch("/discover/movie", {
      with_genres: data.genreId,
      sort_by: "popularity.desc",
    });
    return mapList(res.results, "movie");
  });

// Languages we show on the upcoming calendar: Hollywood, Bollywood, Japanese,
// and the rest of Indian cinema (South Indian included).
const UPCOMING_LANGUAGES = new Set(["en", "hi", "ja", "te", "ta", "ml", "kn", "bn", "mr", "pa"]);

// Avengers: Doomsday, Ramayana, Dune: Part Three, Godzilla Minus Zero
const PINNED_ANTICIPATED = [1003596, 656908, 1170608, 1381071];

export const getUpcoming = createServerFn({ method: "GET" }).handler(async () => {
  // Only titles releasing from tomorrow onward, so anything already out disappears automatically.
  const now = Date.now();
  const tomorrow = new Date(now + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const fourMonthsOut = new Date(now + 120 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const currentYear = new Date(now).getUTCFullYear();
  const endOfYear = `${currentYear}-12-31`;

  // Pull several pages sorted by popularity so we keep the most anticipated
  // titles and skip obscure ones, across the next ~4 months.
  const pages = await Promise.all(
    [1, 2, 3, 4, 5, 6].map((page) =>
      authFetch("/discover/movie", {
        "primary_release_date.gte": tomorrow,
        "primary_release_date.lte": fourMonthsOut,
        sort_by: "popularity.desc",
        with_release_type: "2|3",
        page,
      }),
    ),
  );

  const seen = new Set<number>();
  const items: TmdbItem[] = [];
  const byPopularity: { item: TmdbItem; popularity: number }[] = [];
  for (const res of pages) {
    for (const raw of (res.results || []) as (RawItem & { original_language?: string; popularity?: number })[]) {
      if (!raw.original_language || !UPCOMING_LANGUAGES.has(raw.original_language)) continue;
      if (seen.has(raw.id)) continue;
      seen.add(raw.id);
      const item = mapItem(raw, "movie");
      if (!item.posterPath) continue;
      items.push(item);
      byPopularity.push({ item, popularity: raw.popularity || 0 });
    }
  }

  // Hand-picked most anticipated titles (in display order). Released or
  // next-year titles drop out automatically; popularity fills any gaps.
  const pinned = await Promise.all(
    PINNED_ANTICIPATED.map((id) => authFetch(`/movie/${id}`).then((r) => mapItem(r, "movie")).catch(() => null)),
  );
  const anticipated = pinned.filter(
    (i): i is TmdbItem => !!i && !!i.releaseDate && i.releaseDate >= tomorrow && i.releaseDate <= endOfYear,
  );
  for (const { item } of byPopularity
    .filter(({ item }) => item.releaseDate && item.releaseDate <= endOfYear)
    .sort((a, b) => b.popularity - a.popularity)) {
    if (anticipated.length >= 4) break;
    if (!anticipated.some((a) => a.id === item.id)) anticipated.push(item);
  }

  // Chronological order for the timeline.
  items.sort((a, b) => (a.releaseDate || "").localeCompare(b.releaseDate || ""));
  return { items, anticipated, year: currentYear };
});


export const searchContent = createServerFn({ method: "GET" })
  .inputValidator((input: { query: string }) =>
    z.object({ query: z.string().min(1).max(120) }).parse(input),
  )
  .handler(async ({ data }) => {
    const res = await authFetch("/search/multi", { query: data.query, include_adult: "false" });
    return mapList((res.results || []).filter((r: RawItem) => r.media_type !== "person"));
  });

export const getDetails = createServerFn({ method: "GET" })
  .inputValidator((input: { id: number; mediaType: "movie" | "tv" }) =>
    z.object({ id: z.number(), mediaType: z.enum(["movie", "tv"]) }).parse(input),
  )
  .handler(async ({ data }): Promise<TmdbDetails> => {
    const { id, mediaType } = data;
    const raw = await authFetch(`/${mediaType}/${id}`, {
      append_to_response: "credits,videos,similar",
    });

    const cast = (raw.credits?.cast || []).slice(0, 12).map((c: any) => ({
      id: c.id,
      name: c.name,
      character: c.character || "",
      profilePath: c.profile_path,
    }));

    const director =
      (raw.credits?.crew || []).find((c: any) => c.job === "Director")?.name ||
      (raw.created_by?.[0]?.name ?? null);

    const trailer =
      (raw.videos?.results || []).find(
        (v: any) => v.site === "YouTube" && v.type === "Trailer",
      ) || (raw.videos?.results || []).find((v: any) => v.site === "YouTube");

    const base = mapItem(raw, mediaType);

    const seasons = (raw.seasons || [])
      .filter((s: any) => s.season_number >= 1)
      .map((s: any) => ({
        seasonNumber: s.season_number,
        name: s.name || `Season ${s.season_number}`,
        episodeCount: s.episode_count || 0,
      }));

    return {
      ...base,
      genres: raw.genres || [],
      runtime: raw.runtime ?? raw.episode_run_time?.[0] ?? null,
      tagline: raw.tagline || null,
      cast,
      director: director ?? null,
      trailerKey: trailer?.key ?? null,
      similar: mapList(raw.similar?.results || [], mediaType).slice(0, 12),
      numberOfSeasons: raw.number_of_seasons ?? null,
      seasons,
    };
  });

export const getSeasonEpisodes = createServerFn({ method: "GET" })
  .inputValidator((input: { id: number; season: number }) =>
    z.object({ id: z.number(), season: z.number().min(1) }).parse(input),
  )
  .handler(async ({ data }): Promise<TmdbEpisode[]> => {
    const raw = await authFetch(`/tv/${data.id}/season/${data.season}`);
    return (raw.episodes || []).map((e: any) => ({
      episodeNumber: e.episode_number,
      name: e.name || `Episode ${e.episode_number}`,
    }));
  });

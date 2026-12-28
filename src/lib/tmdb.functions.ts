import { createServerFn } from "@tanstack/react-start";
import { discovery } from "./services";
import { z } from "zod";
import type { TmdbItem, TmdbDetails, TmdbEpisode } from "./tmdb";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ownsTitle, type OwnedTitlesClient } from "./own-titles";

import {
  rankReleases,
  released,
  interest,
  type Market,
  type Contender,
  calendarDay,
  calendarWindow,
  futureItems,
  mergeCalendar,
  theatricalDate,
  releaseRegion,
  KNOWN_RELEASES,
  UPCOMING_LANGUAGES,
} from "./upcoming";

const requestCache = new Map<string, { expires: number; value: Promise<RawResponse> }>();

const BASE = "https://api.themoviedb.org/3";

function authFetch(path: string, params: Record<string, string | number> = {}) {
  const key = process.env.TMDB_API_KEY?.trim();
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

  const cacheKey = `${path}?${JSON.stringify(params)}`;
  const cached = requestCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.value;
  // `cf` asks the hosting edge to keep TMDB answers for 10 minutes, so cold
  // server instances answer from the nearby edge cache instead of TMDB.
  const init = {
    headers,
    signal: AbortSignal.timeout(5500),
    cf: { cacheTtl: 600, cacheEverything: true },
  } as RequestInit;
  const value: Promise<RawResponse> = fetch(url.toString(), init)
    .then(async (r) => {
      if (!r.ok) throw new Error(`TMDB request failed: ${r.status}`);
      return r.json();
    })
    .catch((error) => {
      requestCache.delete(cacheKey);
      throw error;
    });
  if (requestCache.size >= 300) requestCache.delete(requestCache.keys().next().value || "");
  requestCache.set(cacheKey, { expires: Date.now() + 5 * 60_000, value });
  return value;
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
  original_language?: string;
  popularity?: number;
};

type RawResponse = RawItem & {
  results?: RawItem[];
  status?: string;
  total_pages?: number;
  credits?: {
    cast?: { id: number; name: string; character?: string; profile_path: string | null }[];
    crew?: { name: string; job: string }[];
  };
  videos?: { results?: { site: string; type: string; key: string }[] };
  similar?: { results?: RawItem[] };
  created_by?: { name: string }[];
  genres?: TmdbDetails["genres"];
  runtime?: number;
  episode_run_time?: number[];
  tagline?: string;
  number_of_seasons?: number;
  seasons?: { season_number: number; name: string; episode_count: number }[];
  episodes?: { episode_number: number; name: string; air_date?: string | null }[];
  release_dates?: Parameters<typeof theatricalDate>[0]["release_dates"];
};

function mapItem(raw: RawItem, fallbackType: "movie" | "tv" = "movie"): TmdbItem {
  const mediaType = (
    raw.media_type === "tv" ? "tv" : raw.media_type === "movie" ? "movie" : fallbackType
  ) as "movie" | "tv";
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
    popularity: raw.popularity,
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

// Top 10 of the week: TMDB weekly trending movies, keeping well-rated ones first.
export const getTopWeek = createServerFn({ method: "GET" }).handler(async () => {
  const [p1, p2] = await Promise.all([
    authFetch("/trending/movie/week"),
    authFetch("/trending/movie/week", { page: 2 }).catch(() => ({ results: [] })),
  ]);
  const all = mapList([...(p1.results || []), ...(p2.results || [])], "movie").filter(
    (i) => i.posterPath,
  );
  const good = all.filter((i) => i.voteAverage >= 6.5);
  const rest = all.filter((i) => i.voteAverage < 6.5);
  return [...good, ...rest];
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
    "primary_release_date.lte": calendarDay(),
    sort_by: "popularity.desc",
    region: "IN",
  });
  return mapList(res.results, "movie");
});

export const getServicePage = createServerFn({ method: "GET" })
  .validator((input: { slug: string; region: "US" | "IN"; type: "movie" | "tv"; page: number }) =>
    z
      .object({
        slug: z.string().min(1).max(32),
        region: z.enum(["US", "IN"]),
        type: z.enum(["movie", "tv"]),
        page: z.number().int().min(1).max(500),
      })
      .parse(input),
  )
  .handler(async ({ data: { slug, region, type, page } }) => {
    const today = calendarDay();
    const raw = await authFetch("/discover/" + type, discovery(slug, region, type, page, today));
    return {
      items: mapList(raw.results, type).filter((i) => released(i, today)),
      more: page < Math.min(raw.total_pages ?? 1, 500),
    };
  });

export const getByGenre = createServerFn({ method: "GET" })
  .validator((input: { genreId: number }) => z.object({ genreId: z.number() }).parse(input))
  .handler(async ({ data }) => {
    const res = await authFetch("/discover/movie", {
      with_genres: data.genreId,
      "primary_release_date.lte": calendarDay(),
      sort_by: "popularity.desc",
    });
    return mapList(res.results, "movie");
  });

// Keep the long-range chart independent of the four-month calendar. Discover
// has no upper date bound here. Only fetch details for leading candidates.
export const getAnticipated = createServerFn({ method: "GET" }).handler(async () =>
  audienceChart(),
);
async function audienceChart() {
  if (!process.env.TMDB_API_KEY) return [];
  const today = calendarDay();
  const { tomorrow } = calendarWindow(today);
  const discover = (market: Market) =>
    authFetch("/discover/movie", {
      with_origin_country: market,
      ...(market === "US" ? { with_original_language: "en" } : {}),
      "primary_release_date.gte": tomorrow,
      sort_by: "popularity.desc",
      include_adult: "false",
    }).then((r) => r.results ?? []);
  const [us, india, day, week] = await Promise.all([
    discover("US").catch(() => []),
    discover("IN").catch(() => []),
    authFetch("/trending/movie/day")
      .then((r) => r.results ?? [])
      .catch(() => []),
    authFetch("/trending/movie/week")
      .then((r) => r.results ?? [])
      .catch(() => []),
  ]);
  const contenders: Contender[] = [];
  const position = (list: RawItem[], id: number) =>
    list.findIndex((x) => x.id === id) + 1 || undefined;
  for (const market of ["IN", "US"] as const) {
    const candidates = (market === "IN" ? india : us)
      .filter((raw) => raw.poster_path && raw.release_date && raw.release_date > today)
      .map((raw) => ({
        ...mapItem(raw),
        market,
        dayRank: position(day, raw.id),
        weekRank: position(week, raw.id),
      }))
      .sort((a, b) => interest(b) - interest(a));
    contenders.push(...candidates.slice(0, 5));
  }
  // Avoid reissues, cancellations and unconfirmed placeholders.
  const verified = await Promise.all(
    contenders.map(async (item) => {
      try {
        const detail = await authFetch(`/movie/${item.id}`, {
          append_to_response: "release_dates",
        });
        const date = theatricalDate(detail, item.market!);
        if (
          !date ||
          date <= today ||
          !["Planned", "In Production", "Post Production"].includes(detail.status ?? "")
        )
          return null;
        return { ...item, releaseDate: date };
      } catch {
        return null;
      }
    }),
  );
  const ranked = rankReleases(
    verified.flatMap((item) => (item ? [item] : [])),
    [],
    today,
  );
  return ranked;
}

type CalendarPayload = { items: TmdbItem[]; anticipated: Contender[]; year: number; today: string };
let calendarRefresh: Promise<CalendarPayload> | undefined;

let memoCalendar: { at: number; today: string; value: CalendarPayload } | undefined;

// Keep the shared response small. Details pages fetch full synopses separately.
export const getUpcoming = createServerFn({ method: "GET" }).handler(async () => {
  const calendar = await readCalendar();
  return {
    ...calendar,
    items: calendar.items.map((item) => ({ ...item, overview: "", genreIds: [] as number[] })),
  };
});

async function readCalendar(): Promise<CalendarPayload> {
  // In-memory copy skips the database round trip for repeat visits (same day, 2 min).
  const todayKey = calendarDay();
  if (memoCalendar && memoCalendar.today === todayKey && Date.now() - memoCalendar.at < 2 * 60_000)
    return memoCalendar.value;
  const value = await loadUpcoming();
  memoCalendar = { at: Date.now(), today: todayKey, value };
  return value;
}

async function loadUpcoming(): Promise<CalendarPayload> {
  // Server-owned public catalogue: no caller-supplied IDs or data can be written.
  const { supabase } = await import("@/integrations/supabase/client");
  const today = calendarDay();
  const { tomorrow, end } = calendarWindow(today);
  const year = Number(today.slice(0, 4));
  const { data: cache, error } = await supabase
    .from("upcoming_calendar_cache")
    .select("payload, updated_at")
    .eq("id", "calendar")
    .abortSignal(AbortSignal.timeout(3500))
    .maybeSingle();
  const payload = cache?.payload as unknown as CalendarPayload | undefined;
  const saved =
    Array.isArray(payload?.items) && Array.isArray(payload?.anticipated) ? payload : undefined;
  const format = (data: CalendarPayload): CalendarPayload => {
    const items = futureItems(data.items, today, end);
    return { items, anticipated: rankReleases(data.anticipated, [], today), year, today };
  };
  const fresh = Date.now() - Date.parse(cache?.updated_at || "") < 30 * 60_000;
  const fallback = saved && format(saved);
  if (fallback && (!process.env.TMDB_API_KEY || (fresh && saved.today === today))) return fallback;
  const serveStale = fallback && fallback.items.length > 0;
  if (calendarRefresh) return serveStale ? fallback : format(await calendarRefresh);
  calendarRefresh = (async () => {
    const chart = audienceChart().catch(() => []);
    const previous = saved?.items || [];
    const knownIds = new Set(previous.map((i) => i.id));
    const markets = [
      { region: "US", languages: "en" },
      { region: "IN", languages: "hi|te|ta|ml|kn|bn|mr|pa" },
      { region: "JP", languages: "ja" },
    ];
    const discovered = await Promise.allSettled(
      markets.map(async (market) => {
        const params = {
          region: market.region,
          with_original_language: market.languages,
          "release_date.gte": tomorrow,
          "release_date.lte": end,
          with_release_type: "3|2",
          sort_by: "popularity.desc",
        };
        const first = await authFetch("/discover/movie", { ...params, page: 1 });
        const rest: RawResponse[] = [];
        // Keep parallel discovery bounded even for a very large market.
        for (let page = 2; page <= Math.min(first.total_pages || 1, 30); page += 3) {
          const size = Math.min(3, Math.min(first.total_pages || 1, 30) - page + 1);
          const pages = await Promise.allSettled(
            Array.from({ length: size }, (_, i) =>
              authFetch("/discover/movie", { ...params, page: page + i }),
            ),
          );
          for (const result of pages) if (result.status === "fulfilled") rest.push(result.value);
        }
        return (
          [first, ...rest]
            .flatMap((page) => page.results ?? [])
            .filter(
              (raw) =>
                raw.original_language &&
                UPCOMING_LANGUAGES.has(raw.original_language) &&
                raw.poster_path,
            )
            // Only discover notable titles; known films never fall out when their score changes.
            .filter(
              (raw) =>
                knownIds.has(raw.id) ||
                (raw.popularity || 0) >= 3 ||
                KNOWN_RELEASES.includes(raw.id),
            )
            .map((raw) => mapItem(raw, "movie"))
        );
      }),
    );
    const incoming = discovered.flatMap((result) =>
      result.status === "fulfilled" ? result.value : [],
    );
    if (discovered.every((result) => result.status === "rejected"))
      throw new Error("Release discovery unavailable");
    // A cold read already has regional dates from discover. Recheck the full
    // previous list in the background when a saved calendar exists.
    const ids = [
      ...new Set([...(serveStale ? previous.map((i) => i.id) : []), ...KNOWN_RELEASES, 1400940]),
    ];
    const refreshed: TmdbItem[] = [];
    for (let offset = 0; offset < ids.length; offset += 8) {
      const batch = await Promise.all(
        ids.slice(offset, offset + 8).map(async (id) => {
          try {
            const raw = await authFetch(`/movie/${id}`, { append_to_response: "release_dates" });
            const date = theatricalDate(raw, releaseRegion(raw.original_language));
            return {
              ...mapItem(raw, "movie"),
              releaseDate: date ?? previous.find((item) => item.id === id)?.releaseDate ?? null,
            };
          } catch {
            return previous.find((i) => i.id === id) || null;
          }
        }),
      );
      refreshed.push(...batch.filter((i): i is TmdbItem => i !== null));
    }
    const items = futureItems(mergeCalendar(previous, [...incoming, ...refreshed]), today, end);
    const live = await chart;
    const anticipated =
      live.length === 4 ? live : rankReleases(live, saved?.anticipated ?? [], today);
    const payload = { items, anticipated, year, today };
    // A failed read must never be followed by a destructive refresh write.
    if (!error && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: writeError } = await supabaseAdmin.from("upcoming_calendar_cache").upsert({
        id: "calendar",
        payload: JSON.parse(JSON.stringify(payload)),
        updated_at: new Date().toISOString(),
      });
      if (writeError) console.warn("Could not persist release calendar");
    }
    return payload;
  })();
  if (serveStale) {
    calendarRefresh
      .then((value) => {
        memoCalendar = { at: Date.now(), today, value };
      })
      .catch(() => undefined)
      .finally(() => {
        calendarRefresh = undefined;
      });
    return fallback;
  }
  try {
    return format(await calendarRefresh);
  } catch (error) {
    if (saved) return format(saved);
    throw error;
  } finally {
    calendarRefresh = undefined;
  }
}

export const searchContent = createServerFn({ method: "GET" })
  .validator((input: { query: string; quick?: boolean }) =>
    z.object({ query: z.string().min(1).max(120), quick: z.boolean().optional() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { queryVariants, rankByMatch, similarity, matches } = await import("./fuzzy");
    let available = false;
    const run = async (q: string) => {
      try {
        const res = await authFetch("/search/multi", { query: q, include_adult: "false" });
        available = true;
        return (res.results ?? []).filter(
          (r) => r.media_type !== "person" && (r.poster_path || r.backdrop_path),
        );
      } catch {
        return [];
      }
    };
    const { library } = await import("./catalog");
    const local = matches(data.query, library, 12);
    const likely = local[0]?.title;
    const variants = queryVariants(data.query);
    // If the local catalogue has a strong answer, keep the quick query small.
    if (data.quick && likely && similarity(data.query, likely) >= 0.91) variants.length = 0;
    if (likely && similarity(data.query, likely) < 0.91) variants.unshift(likely);
    variants.length = Math.min(variants.length, data.quick ? 2 : 4);
    const [exact, ...others] = await Promise.all([run(data.query), ...variants.map(run)]);
    if (!available) {
      const cached = data.quick ? memoCalendar?.value : await readCalendar().catch(() => null);
      const items = [...library, ...(cached?.items ?? [])].filter(
        (item) => similarity(data.query, item.title) >= 0.65,
      );
      return {
        results: rankByMatch(data.query, items).slice(0, 40),
        correctedTo: null,
        limited: true,
      };
    }
    const seen = new Set<string>();
    const merged: TmdbItem[] = [];
    for (const r of [...exact, ...others.flat()]) {
      const item = mapItem(r);
      const key = `${item.mediaType}-${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!exact.includes(r) && similarity(data.query, item.title) < 0.64) continue;
      merged.push(item);
    }
    for (const item of local) if (!seen.has(item.mediaType + "-" + item.id)) merged.push(item);
    const results = rankByMatch(data.query, merged, (i) => i.popularity ?? 0).slice(
      0,
      data.quick ? 10 : 40,
    );
    const top = results[0];
    const correctedTo =
      top &&
      !exact.some((r) => r.id === top.id && r.media_type === top.mediaType) &&
      similarity(data.query, top.title) < 1
        ? top.title
        : null;
    return { results, correctedTo, limited: false };
  });

async function backupItem(id: number, mediaType: TmdbItem["mediaType"]) {
  const { library } = await import("./catalog");
  const cached = library.find((item) => item.id === id && item.mediaType === mediaType);
  if (cached) return cached;
  if (mediaType === "movie") {
    const calendar = await readCalendar().catch(() => null);
    return calendar?.items.find((item) => item.id === id);
  }
}

export const getDetails = createServerFn({ method: "GET" })
  .validator((input: { id: number; mediaType: "movie" | "tv" }) =>
    z
      .object({
        id: z.number().int().positive().max(100_000_000),
        mediaType: z.enum(["movie", "tv"]),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<TmdbDetails> => {
    const { id, mediaType } = data;
    let raw: RawResponse;
    try {
      raw = await authFetch(`/${mediaType}/${id}`, {
        append_to_response: "credits,videos,similar",
      });
    } catch (error) {
      const cached = await backupItem(id, mediaType);
      if (!cached) throw error;
      const { previewDetails } = await import("./catalog");
      return previewDetails(cached);
    }

    const cast = (raw.credits?.cast || []).slice(0, 12).map((c) => ({
      id: c.id,
      name: c.name,
      character: c.character || "",
      profilePath: c.profile_path,
    }));

    const director =
      (raw.credits?.crew || []).find((c) => c.job === "Director")?.name ||
      (raw.created_by?.[0]?.name ?? null);

    const trailer =
      (raw.videos?.results || []).find((v) => v.site === "YouTube" && v.type === "Trailer") ||
      (raw.videos?.results || []).find((v) => v.site === "YouTube");

    const base = mapItem(raw, mediaType);

    const seasons = (raw.seasons || [])
      .filter((s) => s.season_number >= 1)
      .map((s) => ({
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

// Lightweight card data (no credits/videos/similar) for the signed-in user's own
// lists (ratings, history, watchlist). Sign-in is required and the title must be
// one the caller already rated, watched or saved.
export const getBasic = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { id: number; mediaType: "movie" | "tv" }) =>
    z
      .object({
        id: z.number().int().positive().max(100_000_000),
        mediaType: z.enum(["movie", "tv"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<TmdbItem> => {
    const allowed = await ownsTitle(
      context.supabase as unknown as OwnedTitlesClient,
      context.userId,
      data.mediaType,
      data.id,
    );
    if (!allowed) throw new Error("Title is not in your lists");
    try {
      return mapItem(await authFetch(`/${data.mediaType}/${data.id}`), data.mediaType);
    } catch (error) {
      const cached = await backupItem(data.id, data.mediaType);
      if (!cached) throw error;
      return cached;
    }
  });

export const getSeasonEpisodes = createServerFn({ method: "GET" })
  .validator((input: { id: number; season: number }) =>
    z
      .object({
        id: z.number().int().positive().max(100_000_000),
        season: z.number().int().min(1).max(200),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<TmdbEpisode[]> => {
    const raw = await authFetch(`/tv/${data.id}/season/${data.season}`);
    return (raw.episodes || []).map((e) => ({
      episodeNumber: e.episode_number,
      name: e.name || `Episode ${e.episode_number}`,
      airDate: e.air_date ?? null,
    }));
  });

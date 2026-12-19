import type { TmdbItem } from "./tmdb";

export const KNOWN_RELEASES = [1003596, 656908, 1170608, 1381071];
export const UPCOMING_LANGUAGES = new Set([
  "en",
  "hi",
  "ja",
  "te",
  "ta",
  "ml",
  "kn",
  "bn",
  "mr",
  "pa",
]);

export function calendarDay(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function calendarWindow(today: string) {
  const d = new Date(`${today}T00:00:00Z`);
  const targetMonth = d.getUTCMonth() + 4;
  const end = new Date(Date.UTC(d.getUTCFullYear(), targetMonth + 1, 0));
  end.setUTCDate(Math.min(d.getUTCDate(), end.getUTCDate()));
  const tomorrow = new Date(d.getTime() + 86400000).toISOString().slice(0, 10);
  return { tomorrow, end: end.toISOString().slice(0, 10) };
}

export function futureItems(items: TmdbItem[], today: string, end?: string) {
  return items
    .filter((i) => i.releaseDate && i.releaseDate > today && (!end || i.releaseDate <= end))
    .sort((a, b) => (a.releaseDate || "").localeCompare(b.releaseDate || ""));
}

// A missing discovery result is not evidence that a film has been released.
export function mergeCalendar(previous: TmdbItem[], incoming: TmdbItem[]) {
  const byId = new Map(previous.map((i) => [i.id, i]));
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()];
}

export function theatricalDate(
  raw: {
    release_date?: string;
    release_dates?: {
      results?: { iso_3166_1: string; release_dates: { type: number; release_date: string }[] }[];
    };
  },
  region: string,
) {
  const dates =
    raw.release_dates?.results?.find((r) => r.iso_3166_1 === region)?.release_dates || [];
  for (const type of [3, 2]) {
    const date = dates
      .filter((d) => d.type === type)
      .map((d) => d.release_date.slice(0, 10))
      .sort()[0];
    if (date) return date;
  }
  return raw.release_date || null;
}

export function releaseRegion(language?: string) {
  return language === "ja" ? "JP" : language === "en" ? "US" : "IN";
}

// Only a valid, reached release date qualifies for a home recommendation.
// Use the later date when the calendar knows about a theatrical delay.
export function released(
  item: { releaseDate?: string | null; id: number; mediaType: string },
  today: string,
  upcoming?: ReadonlySet<number>,
) {
  const date = item.releaseDate;
  if (!date || date > today || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const timestamp = Date.parse(date);
  return (
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().startsWith(date) &&
    (item.mediaType !== "movie" || !upcoming?.has(item.id))
  );
}

export type Market = "IN" | "US";
export type Contender = TmdbItem & { market?: Market; dayRank?: number; weekRank?: number };

// A log scale keeps a single blockbuster from drowning out fast-rising films.
// Trend ranks are positions in the first 20 movies, not user vote counts.
export function interest(item: Contender) {
  const boost = (rank?: number) => (rank && rank > 0 ? Math.max(0, 21 - rank) / 20 : 0);
  return (
    Math.log1p(Math.max(0, item.popularity ?? 0)) +
    1.5 * boost(item.dayRank) +
    0.75 * boost(item.weekRank)
  );
}

export function rankReleases(items: Contender[], previous: Contender[], today: string) {
  const films = new Map(previous.map((item) => [item.id, item]));
  for (const item of items) films.set(item.id, item);
  const sorted = [...films.values()]
    .filter(
      (item) =>
        item.mediaType === "movie" &&
        item.releaseDate &&
        item.releaseDate > today &&
        (item.popularity || item.dayRank || item.weekRank),
    )
    .sort((a, b) => interest(b) - interest(a) || a.id - b.id);
  const leaders = (["IN", "US"] as const)
    .map((market) => sorted.find((item) => item.market === market))
    .filter(Boolean);
  const selected = new Set(leaders);
  for (const item of sorted) {
    if (selected.size >= 4) break;
    selected.add(item);
  }
  return sorted.filter((item) => selected.has(item));
}

import type { QueryClient } from "@tanstack/react-query";
import { library } from "./catalog";
import type { TmdbItem } from "./tmdb";
import { matches } from "./fuzzy";

// Only read public catalogue queries. Never index account or profile data.
export function cachedMatches(
  client: QueryClient,
  query: string,
  live: TmdbItem[] = [],
  limit = 6,
) {
  if (query.length < 2 || query.length > 120) return [];
  const items = [...live];
  for (const {
    queryKey: [key],
    state,
  } of client.getQueryCache().getAll().reverse()) {
    const data = state.data;
    if (!data) continue;
    if (
      ["trending", "popular", "topRated", "topWeek", "nowPlaying", "bollywood", "genre"].includes(
        String(key),
      ) &&
      Array.isArray(data)
    )
      items.push(...data);
    if (
      key === "upcoming" &&
      typeof data === "object" &&
      "items" in data &&
      Array.isArray(data.items)
    )
      items.push(...(data as { items: TmdbItem[] }).items.slice(0, 100));
    if (key === "search-quick" || key === "search")
      items.push(...(data as { results: TmdbItem[] }).results);
    if (key === "service")
      for (const page of (data as { pages: { items: TmdbItem[] }[] }).pages.slice(0, 3))
        items.push(...page.items);
    if (items.length >= 600) break;
  }
  const ranked = matches(query, items.concat(library), limit);
  // A live title may match TMDB's original-language alias, which is not
  // always a close match to the displayed translation.
  const known = new Set(ranked.map((item) => item.mediaType + item.id));
  return ranked.concat(live.filter((item) => !known.has(item.mediaType + item.id))).slice(0, limit);
}

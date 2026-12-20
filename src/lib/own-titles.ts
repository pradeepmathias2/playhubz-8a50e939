// A signed-in user's "own" titles are the ones they rated, watched or saved.
// Lightweight card lookups are limited to these so the catalogue key is never
// spent on records a caller merely picked.
const OWNED_TABLES = ["movie_votes", "watch_history", "watchlist"] as const;

interface OwnedQuery extends PromiseLike<{ data: unknown[] | null; error: unknown }> {
  select(columns: string): OwnedQuery;
  eq(column: string, value: string | number): OwnedQuery;
  limit(count: number): OwnedQuery;
}
export interface OwnedTitlesClient {
  from(table: (typeof OWNED_TABLES)[number]): OwnedQuery;
}

export async function ownsTitle(
  client: OwnedTitlesClient,
  userId: string,
  mediaType: "movie" | "tv",
  id: number,
): Promise<boolean> {
  if (!userId) return false;
  const results = await Promise.all(
    OWNED_TABLES.map((table) =>
      client
        .from(table)
        .select("tmdb_id")
        .eq("user_id", userId)
        .eq("media_type", mediaType)
        .eq("tmdb_id", id)
        .limit(1),
    ),
  );
  return results.some((result) => !result.error && (result.data?.length ?? 0) > 0);
}

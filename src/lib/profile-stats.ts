import { supabase } from "@/integrations/supabase/client";
import type { TmdbItem } from "@/lib/tmdb";

export async function loadStats(uid: string) {
  const [hist, votes, wl] = await Promise.all([
    supabase
      .from("watch_history")
      .select("item, last_watched_at", { count: "exact" })
      .eq("user_id", uid)
      .order("last_watched_at", { ascending: false })
      .limit(20),
    supabase
      .from("movie_votes")
      .select("media_type, tmdb_id, rating, updated_at")
      .eq("user_id", uid)
      .order("updated_at", { ascending: false })
      .limit(500),
    supabase.from("watchlist").select("id", { count: "exact", head: true }).eq("user_id", uid),
  ]);
  const error = hist.error ?? votes.error ?? wl.error;
  if (error) throw error;
  return {
    history: (hist.data ?? []).map((r) => r.item as unknown as TmdbItem),
    historyCount: hist.count ?? hist.data?.length ?? 0,
    votes: votes.data ?? [],
    watchlistCount: wl.count ?? 0,
  };
}

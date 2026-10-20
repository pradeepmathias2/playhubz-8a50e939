// Watchlist saved to the signed-in user's account.
import type { TmdbItem } from "./tmdb";
import { supabase } from "@/integrations/supabase/client";

const EVENT = "playhub:watchlist-updated";

async function currentUserId() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

export async function getWatchlist(): Promise<TmdbItem[]> {
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from("watchlist")
    .select("item")
    .order("created_at", { ascending: false });
  if (error) return [];
  return (data ?? []).map((r) => r.item as unknown as TmdbItem);
}

export async function inWatchlist(id: number, mediaType: "movie" | "tv") {
  const uid = await currentUserId();
  if (!uid) return false;
  const { data } = await supabase
    .from("watchlist")
    .select("id")
    .eq("tmdb_id", id)
    .eq("media_type", mediaType)
    .maybeSingle();
  return !!data;
}

/** Returns new saved state, or null when not signed in. */
export async function toggleWatchlist(item: TmdbItem): Promise<boolean | null> {
  const uid = await currentUserId();
  if (!uid) return null;
  const exists = await inWatchlist(item.id, item.mediaType);
  if (exists) {
    await supabase.from("watchlist").delete().eq("tmdb_id", item.id).eq("media_type", item.mediaType);
  } else {
    await supabase.from("watchlist").insert({
      user_id: uid,
      tmdb_id: item.id,
      media_type: item.mediaType,
      item: item as never,
    });
  }
  window.dispatchEvent(new Event(EVENT));
  return !exists;
}

export function subscribeWatchlist(cb: () => void) {
  window.addEventListener(EVENT, cb);
  const { data: sub } = supabase.auth.onAuthStateChange((e) => {
    if (e === "SIGNED_IN" || e === "SIGNED_OUT") cb();
  });
  return () => {
    window.removeEventListener(EVENT, cb);
    sub.subscription.unsubscribe();
  };
}

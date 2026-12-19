import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { inWatchlist, subscribeWatchlist, toggleWatchlist } from "@/lib/watchlist";
import type { TmdbItem } from "@/lib/tmdb";

export function WatchlistButton({ item, compact = false }: { item: TmdbItem; compact?: boolean }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    if (!user) {
      setSaved(false);
      return;
    }
    let current = true;
    const sync = async () => {
      const value = await inWatchlist(item.id, item.mediaType);
      if (current) setSaved(value);
    };
    void sync();
    const unsubscribe = subscribeWatchlist(sync);
    return () => {
      current = false;
      unsubscribe();
    };
  }, [item.id, item.mediaType, user]);

  const signIn = () => {
    toast("Sign in to save titles to your Watchlist");
    void navigate({ to: "/auth", search: { redirect: `/title/${item.mediaType}/${item.id}` } });
  };

  const toggle = async () => {
    if (!user) return signIn();
    if (busy) return;
    setBusy(true);
    setPulse((n) => n + 1);
    setSaved(!saved);
    try {
      const result = await toggleWatchlist(item);
      if (result === null) return signIn();
      setSaved(result);
      void client.invalidateQueries({ queryKey: ["profile-stats", user.id] });
    } catch {
      setSaved(saved);
      toast.error("Couldn't update your watchlist. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const Icon = saved ? BookmarkCheck : Bookmark;
  const label = saved ? "Remove from watchlist" : "Add to watchlist";
  return (
    <button
      type="button"
      title={label}
      aria-label={compact ? label : undefined}
      aria-pressed={saved}
      disabled={busy}
      onClick={toggle}
      className={`pressable glass relative inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors hover:bg-white/20 ${compact ? "size-11 sm:size-12" : "h-11 px-5"}`}
    >
      {pulse > 0 && saved && (
        <span
          key={pulse}
          aria-hidden
          className="wl-ring pointer-events-none absolute inset-0 rounded-full"
        />
      )}
      <Icon
        key={`icon-${pulse}`}
        className={`size-5 ${saved ? "text-primary" : ""} ${pulse ? "wl-icon" : ""}`}
      />
      {!compact && (saved ? "In Watchlist" : "Watchlist")}
    </button>
  );
}

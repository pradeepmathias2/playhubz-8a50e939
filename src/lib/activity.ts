import { useEffect, useRef, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ActivityLedger, dayStr, ForegroundClock, summarize, type Days } from "./activity-ledger";
import type { PlayerTarget } from "./embed";
import { elapsedToProgress, upsertProgress } from "./watch-progress";

const accounts = new Map<string, ActivityLedger>();
function ledger(uid: string) {
  if (!accounts.has(uid)) accounts.set(uid, new ActivityLedger());
  return accounts.get(uid)!;
}
const listeners = new Set<() => void>();
let revision = 0;
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function update() {
  revision++;
  listeners.forEach((fn) => fn());
}

export function useLiveTime(uid: string, base?: Days) {
  useSyncExternalStore(
    subscribe,
    () => revision,
    () => 0,
  );
  return base ? summarize(base, ledger(uid).local) : null;
}

export function readTime(uid: string) {
  const account = ledger(uid);
  return account.serialize(async () => {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase
        .from("user_activity_daily")
        .select("day, active_seconds, watch_seconds")
        .eq("user_id", uid)
        .order("day", { ascending: false })
        .range(offset, offset + 499)
        .abortSignal(AbortSignal.timeout(6000));
      if (error) throw error;
      rows.push(...data);
      if (data.length < 500) break;
    }
    return account.baseline(rows);
  });
}
export const timeQuery = (uid: string) => ({
  queryKey: ["profile-time", uid],
  queryFn: () => readTime(uid),
  staleTime: 10000,
  refetchInterval: 30000,
  refetchOnWindowFocus: true,
});

export async function flushActivity(uid: string) {
  const account = ledger(uid);
  await account
    .serialize(() =>
      account.flush(async (day, delta) => {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user.id !== uid) return false;
        const { error } = await supabase
          .rpc("add_activity", { _day: day, _active: delta.active, _watch: delta.watch })
          .abortSignal(AbortSignal.timeout(6000));
        return !error;
      }),
    )
    .catch(() => undefined);
}

type PlayerSession = {
  ready: () => boolean;
  advance: (seconds: number, uid: string | null) => void;
};
const players = new Set<PlayerSession>();
export function usePlayerTime(
  target: PlayerTarget | null,
  ready: () => boolean,
  saveProgress = false,
) {
  const qc = useQueryClient();
  const latest = useRef({ target, ready });
  latest.current = { target, ready };
  const key = target && [target.mediaType, target.id, target.season, target.episode].join(":");
  useEffect(() => {
    if (!key) return;
    let currentTarget = latest.current.target;
    let owner: string | null = null;
    let elapsed = 0;
    let marked = false;
    const save = () => {
      const item = currentTarget;
      if (!saveProgress || !elapsed || !item) return;
      upsertProgress({
        ...item,
        title: item.title ?? "Untitled",
        posterPath: item.posterPath ?? null,
        progress: elapsedToProgress(elapsed),
      });
    };
    const session: PlayerSession = {
      ready: () => latest.current.ready(),
      advance(seconds, uid) {
        if (uid !== owner) {
          elapsed = 0;
          marked = false;
          owner = uid;
        }
        currentTarget = latest.current.target;
        const previous = elapsed;
        elapsed += seconds;
        if (!previous || Math.floor(previous / 15) !== Math.floor(elapsed / 15)) save();
        const item = latest.current.target;
        if (uid && item && !marked && elapsed >= 120) {
          marked = true;
          void markWatched(item, uid)
            .then((ok) => {
              if (ok) void qc.invalidateQueries({ queryKey: ["profile-stats", uid] });
              else if (owner === uid) marked = false;
            })
            .catch(() => {
              marked = false;
            });
        }
      },
    };
    players.add(session);
    return () => {
      players.delete(session);
      save();
    };
  }, [key, qc, saveProgress]);
}

export function startActivityTracking(getUserId: () => string | null) {
  let lastInput = performance.now();
  let uid = getUserId();
  let clock = new ForegroundClock(lastInput);
  const input = () => {
    lastInput = performance.now();
  };
  const events = ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"] as const;
  events.forEach((e) => window.addEventListener(e, input, { passive: true }));
  const tick = () => {
    const now = performance.now();
    const account = getUserId();
    const player = [...players].find((p) => p.ready());
    const visible = document.visibilityState === "visible" && document.hasFocus();
    if (player && visible) lastInput = now;
    if (uid !== account) clock = new ForegroundClock(now);
    const seconds = clock.sample(now, visible && now - lastInput < 5 * 60000);
    uid = account;
    if (!seconds) return;
    player?.advance(seconds, uid);
    if (!uid) return;
    ledger(uid).add(dayStr(new Date()), seconds, !!player);
    update();
  };
  const flush = () => {
    if (uid) void flushActivity(uid);
  };
  const onChange = () => {
    clock.sample(performance.now(), false);
    if (document.hidden) flush();
    else {
      input();
      update();
    }
  };
  const timer = window.setInterval(tick, 1000);
  const sync = window.setInterval(flush, 10000);
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("pagehide", flush);
  window.addEventListener("online", flush);
  window.addEventListener("focus", input);
  return () => {
    clearInterval(timer);
    clearInterval(sync);
    events.forEach((e) => window.removeEventListener(e, input));
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("pagehide", flush);
    window.removeEventListener("online", flush);
    window.removeEventListener("focus", input);
    flush();
  };
}

async function markWatched(t: PlayerTarget, uid: string) {
  const item = {
    id: t.id,
    mediaType: t.mediaType,
    title: t.title ?? "Untitled",
    posterPath: t.posterPath ?? null,
    backdropPath: null,
    overview: "",
    voteAverage: 0,
    releaseDate: t.releaseDate ?? null,
    genreIds: [],
  };
  const { error } = await supabase.from("watch_history").upsert(
    {
      user_id: uid,
      media_type: t.mediaType,
      tmdb_id: t.id,
      item,
      last_watched_at: new Date().toISOString(),
    },
    { onConflict: "user_id,media_type,tmdb_id" },
  );
  return !error;
}

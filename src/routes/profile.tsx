import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Film, Star, Bookmark, LogOut, PlayCircle, Music2, Sparkles } from "lucide-react";
import { useLogoMotion, setLogoMotion } from "@/hooks/use-logo-motion";
import { useMusicSettings } from "@/components/player/MusicSettings";
import { PhotoEditor } from "@/components/PhotoEditor";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MovieCard } from "@/components/MovieCard";
import { useAuth } from "@/hooks/use-auth";
import { useLiveTime, timeQuery } from "@/lib/activity";
import { loadStats } from "@/lib/profile-stats";
import { getBasic } from "@/lib/tmdb.functions";
import { RATING_LABELS, RATING_COLORS, ratingColor, ratingLabel, type Rating } from "@/lib/ratings";
import type { TmdbItem } from "@/lib/tmdb";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/profile")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "My Profile — PlayHub" },
      {
        name: "description",
        content: "Your PlayHub stats: time spent, titles watched and ratings you've given.",
      },
      { property: "og:title", content: "My Profile — PlayHub" },
      { property: "og:description", content: "Your personal PlayHub dashboard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function fmt(sec: number) {
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60);
  const part = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}h ${part(m)}m ${part(sec % 60)}s` : m ? `${m}m ${part(sec % 60)}s` : `${sec}s`;
}

function TimeStats({ userId }: { userId: string }) {
  const { data, isError } = useQuery(timeQuery(userId));
  const live = useLiveTime(userId, data);
  const placeholder = isError ? "Unavailable" : "…";
  return (
    <>
      <Stat
        icon={<Clock className="h-5 w-5" />}
        label="Time on PlayHub"
        value={live ? fmt(live.total) : placeholder}
        sub={
          live ? (
            <span className="flex flex-wrap gap-x-2 tabular-nums">
              <span>Today {fmt(live.today)}</span>
              <span>7 days {fmt(live.week)}</span>
            </span>
          ) : null
        }
      />
      <Stat
        icon={<PlayCircle className="h-5 w-5" />}
        label="Watch time"
        value={live ? fmt(live.watch) : placeholder}
        sub="Estimated time in active players"
      />
    </>
  );
}

function ProfilePage() {
  const { user, loading } = useAuth();
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="page-width pb-16 pt-24 motion-safe:animate-in motion-safe:fade-in duration-150">
        {!loading && !user ? (
          <div className="mt-10 text-center text-muted-foreground">
            <p>Sign in to see your profile and stats.</p>
            <Link
              to="/auth"
              search={{ redirect: "/profile" }}
              className="mt-4 inline-block rounded-full bg-gradient-primary px-5 py-2 text-sm font-semibold text-primary-foreground"
            >
              Sign in
            </Link>
          </div>
        ) : user ? (
          <Dashboard userId={user.id} email={user.email ?? ""} joined={user.created_at} />
        ) : (
          <div className="animate-pulse space-y-6">
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-full bg-card" />
              <div className="h-8 w-48 rounded bg-card" />
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-28 rounded-2xl bg-card" />
              ))}
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}

function Dashboard({ userId, email, joined }: { userId: string; email: string; joined: string }) {
  const { data, isError } = useQuery({
    queryKey: ["profile-stats", userId],
    queryFn: () => loadStats(userId),
    staleTime: 10000,
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
  });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { signOut, user } = useAuth();
  const music = useMusicSettings();
  const logoMotion = useLogoMotion();

  const doSignOut = async () => {
    try {
      await signOut();
    } catch {
      toast.error("Couldn't sign out. Check your connection and try again.");
      return;
    }
    await qc.cancelQueries();
    qc.clear();
    navigate({ to: "/", replace: true });
  };

  const counts = { 1: 0, 2: 0, 3: 0 } as Record<number, number>;
  for (const v of data?.votes ?? []) counts[v.rating] = (counts[v.rating] ?? 0) + 1;

  return (
    <>
      <div className="mb-8 flex items-center gap-4">
        <PhotoEditor key={userId} userId={userId} email={email} />
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-foreground md:text-3xl">
            My Profile
          </h1>
          <p className="truncate text-sm text-muted-foreground">{email}</p>
          <p className="text-xs text-muted-foreground">
            Member since{" "}
            {new Date(joined).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <TimeStats userId={userId} />
        <Stat
          icon={<Film className="h-5 w-5" />}
          label="Titles watched"
          value={data ? String(data.historyCount) : "…"}
          sub="Movies & shows"
        />
        <Stat
          icon={<Bookmark className="h-5 w-5" />}
          label="Watchlist"
          value={String(data?.watchlistCount ?? "…")}
          sub={
            <Link to="/watchlist" className="text-primary hover:underline">
              Open watchlist
            </Link>
          }
        />
      </div>

      {isError && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          Couldn’t refresh profile data. Retrying automatically.
        </p>
      )}
      <section className="mt-8" aria-labelledby="profile-settings">
        <h2 id="profile-settings" className="mb-3 font-display text-xl font-bold">
          Settings
        </h2>
        <label className="flex cursor-pointer items-center gap-4 rounded-2xl glass p-4">
          <Music2 className="size-5 shrink-0 text-primary" />
          <span className="flex-1">
            <span className="block font-semibold">Background music</span>
            <span className="text-sm text-muted-foreground">
              Play music while browsing. Movie audio and voice chat are separate.
            </span>
          </span>
          <Switch
            aria-label="Background music"
            checked={music.enabled}
            disabled={music.saving}
            onCheckedChange={music.change}
          />
        </label>
        <label className="mt-3 flex cursor-pointer items-center gap-4 rounded-2xl glass p-4">
          <Sparkles className="size-5 shrink-0 text-[#ffda85]" />
          <span className="flex-1">
            <span className="block font-semibold">New Year fireworks</span>
            <span className="text-sm text-muted-foreground">
              Animate the fireworks above the PlayHub logo on this device.
            </span>
          </span>
          <Switch
            aria-label="New Year fireworks"
            checked={logoMotion ?? false}
            onCheckedChange={setLogoMotion}
          />
        </label>
        {user?.email_confirmed_at && user.app_metadata.providers?.includes("google") && (
          <PasswordSetting key={user.id} />
        )}
      </section>

      <section className="mt-10">
        <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold text-foreground">
          <Star className="h-5 w-5 text-primary" /> Community contribution
        </h2>
        <div className="mb-5 flex flex-wrap gap-2 text-sm">
          <span className="rounded-full glass px-3 py-1 text-foreground">
            {(data?.votes.length ?? 0).toLocaleString()}{" "}
            {(data?.votes.length ?? 0) === 1 ? "rating" : "ratings"}
          </span>
          {([1, 2, 3] as Rating[]).map((r) => (
            <span
              key={r}
              className="flex items-center gap-1.5 rounded-full glass px-3 py-1"
              style={{ color: RATING_COLORS[r] }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: RATING_COLORS[r] }}
              />
              {RATING_LABELS[r]} <span className="font-semibold">{counts[r]}</span>
            </span>
          ))}
        </div>
        {data && data.votes.length === 0 && (
          <p className="text-sm text-muted-foreground">
            You haven't rated anything yet. Open a title and cast your vote.
          </p>
        )}
        <div className="poster-grid">
          {(data?.votes ?? []).slice(0, 18).map((v) => (
            <RatedCard
              key={`${v.media_type}-${v.tmdb_id}`}
              mediaType={v.media_type as "movie" | "tv"}
              id={v.tmdb_id}
              rating={v.rating}
            />
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold text-foreground">
          <Film className="h-5 w-5 text-primary" /> Recently watched
        </h2>
        {data && data.history.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Titles appear here after you watch for at least 2 minutes.
          </p>
        )}
        <div className="poster-grid">
          {(data?.history ?? []).slice(0, 30).map((item) => (
            <MovieCard key={`${item.mediaType}-${item.id}`} item={item} />
          ))}
        </div>
      </section>

      <div className="mt-12 flex justify-center">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-2 rounded-full glass px-5 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Sign out?</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to sign out of PlayHub?
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>No</AlertDialogCancel>
              <AlertDialogAction onClick={doSignOut}>Yes, sign out</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </>
  );
}

function PasswordSetting() {
  const [saving, setSaving] = useState(false);
  return (
    <details className="mt-3 rounded-2xl glass p-4">
      <summary className="cursor-pointer font-semibold">Set a password for the app</summary>
      <p className="mt-2 text-sm text-muted-foreground">
        Use your email and this password on the app, TV or website. This replaces any previous
        PlayHub password. Your Google sign-in stays the same.
      </p>
      <form
        className="mt-4 grid max-w-sm gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (saving) return;
          const form = e.currentTarget;
          const values = new FormData(form);
          const password = String(values.get("password") ?? "");
          if (!password || password !== values.get("confirm")) {
            toast.error("The passwords don’t match.");
            return;
          }
          setSaving(true);
          try {
            const { error } = await supabase.auth.updateUser({ password });
            if (error) throw error;
            form.reset();
            form.closest("details")?.removeAttribute("open");
            toast.success("Password saved. You can now sign in with your email.");
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Couldn’t save your password.");
          } finally {
            setSaving(false);
          }
        }}
      >
        <input
          required
          type="password"
          name="password"
          minLength={8}
          autoComplete="new-password"
          aria-label="New password"
          placeholder="New password (8+ characters)"
          disabled={saving}
          className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm"
        />
        <input
          required
          type="password"
          name="confirm"
          minLength={8}
          autoComplete="new-password"
          aria-label="Confirm password"
          placeholder="Confirm password"
          disabled={saving}
          className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm"
        />
        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded-full bg-primary text-sm font-semibold text-primary-foreground"
        >
          {saving ? "Saving…" : "Save password"}
        </button>
      </form>
    </details>
  );
}

function Stat({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl glass p-4">
      <div className="flex items-center gap-2 text-primary">
        {icon}
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <p className="mt-2 font-display text-lg sm:text-2xl tabular-nums font-bold text-foreground">
        {value}
      </p>
      <div className="mt-1 text-xs text-muted-foreground">{sub}</div>
    </div>
  );
}

function RatedCard({
  mediaType,
  id,
  rating,
}: {
  mediaType: "movie" | "tv";
  id: number;
  rating: number;
}) {
  const { data } = useQuery({
    queryKey: ["basic", mediaType, id],
    queryFn: () => getBasic({ data: { id, mediaType } }),
    staleTime: 60 * 60_000,
  });
  if (!data)
    return <div className="aspect-[2/3] w-[150px] animate-pulse rounded-xl bg-card md:w-[180px]" />;
  return (
    <div className="relative [&>div]:w-full">
      <span
        className="absolute left-2 top-2 z-10 rounded-full px-2 py-0.5 text-[11px] font-bold text-primary-foreground shadow-md"
        style={{ backgroundColor: ratingColor(rating) }}
      >
        {ratingLabel(rating)}
      </span>
      <MovieCard item={data as unknown as TmdbItem} />
    </div>
  );
}

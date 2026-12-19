import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { WatchlistButton } from "@/components/WatchlistButton";
import { backdropUrl, backdropSrcSet, posterUrl } from "@/lib/tmdb";
import { CatalogError } from "@/components/CatalogError";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MovieCard } from "@/components/MovieCard";
import type { TmdbItem } from "@/lib/tmdb";
import { getUpcoming } from "@/lib/tmdb.functions";
import { Suspense, useEffect, useState } from "react";
import { calendarDay, futureItems, rankReleases } from "@/lib/upcoming";

const upcomingQ = queryOptions({
  queryKey: ["upcoming"],
  queryFn: ({ client }) =>
    getUpcoming().catch(
      () => client.getQueryData<Awaited<ReturnType<typeof getUpcoming>>>(["upcoming"]) ?? null,
    ),
  staleTime: 5 * 60_000,
  refetchInterval: 5 * 60_000,
  refetchOnWindowFocus: "always",
});

export const Route = createFileRoute("/upcoming")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Upcoming Movies — PlayHub Release Calendar" },
      {
        name: "description",
        content:
          "Browse the PlayHub release calendar: upcoming movies organized by release date, updated daily so titles disappear the moment they release.",
      },
      { property: "og:title", content: "Upcoming Movies — PlayHub Release Calendar" },
      {
        property: "og:description",
        content: "See which movies release next, day by day, on PlayHub.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => {
    // Don't block navigation: start fetching and render the page shell immediately.
    void context.queryClient.prefetchQuery(upcomingQ);
  },
  errorComponent: CatalogError,
  notFoundComponent: () => <div className="p-8 text-foreground">Release calendar not found.</div>,
  component: UpcomingPage,
});

function dateKey(item: TmdbItem) {
  return item.releaseDate || "unknown";
}

const dateLabel = (key: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });

function Headliner({ item, rank }: { item: TmdbItem; rank: number }) {
  const image = backdropUrl(item.backdropPath, "w780") ?? posterUrl(item.posterPath);
  return (
    <li className="relative isolate min-w-0 overflow-hidden rounded-2xl bg-zinc-900">
      <Link
        to="/title/$mediaType/$id"
        params={{ mediaType: item.mediaType, id: String(item.id) }}
        state={{ titlePreview: item }}
        className="group relative flex aspect-[1.96] min-h-48 flex-col justify-end overflow-hidden px-5 py-5 focus-visible:-outline-offset-4 md:aspect-[1.65] lg:aspect-[2.05] lg:p-7"
      >
        {image && (
          <img
            alt=""
            src={image}
            srcSet={backdropSrcSet(item.backdropPath)}
            sizes="(min-width: 768px) 46vw, 92vw"
            fetchPriority="high"
            className="absolute inset-0 -z-20 size-full object-cover motion-safe:transition-transform motion-safe:duration-700 motion-safe:group-hover:scale-[1.035]"
          />
        )}
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,rgba(0,0,0,.95),rgba(0,0,0,.48)_30%,transparent_70%),linear-gradient(95deg,rgba(0,0,0,.48),transparent_66%)]" />
        <div className="flex items-end gap-4 lg:gap-5">
          <span
            aria-label={`Rank ${rank}`}
            className="shrink-0 select-none pr-1 font-display text-[clamp(3.4rem,6vw,6.5rem)] font-bold leading-[.8] tracking-[-.08em] text-primary tabular-nums italic"
          >
            0{rank}
          </span>
          <div className="min-w-0 border-l border-white/40 pl-4 lg:pl-5">
            <time
              dateTime={item.releaseDate!}
              className="block text-[10px] font-bold tracking-[.16em] text-zinc-200 uppercase lg:text-xs"
            >
              {dateLabel(item.releaseDate!, { day: "numeric", month: "short", year: "numeric" })}
            </time>
            <h3 className="mt-1 line-clamp-2 text-xl font-bold leading-[1.08] text-balance [overflow-wrap:anywhere] lg:text-[clamp(1.5rem,2.25vw,2.4rem)]">
              {item.title}
            </h3>
          </div>
          <ArrowUpRight className="ml-auto hidden shrink-0 opacity-80 lg:block motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5" />
        </div>
      </Link>
      <div className="absolute right-3 top-3">
        <WatchlistButton item={item} compact />
      </div>
    </li>
  );
}

function groupByDate(items: TmdbItem[]) {
  const groups = new Map<string, TmdbItem[]>();
  for (const item of items) {
    const key = dateKey(item);
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups.entries()].sort(([a], [b]) =>
    a === "unknown" ? 1 : b === "unknown" ? -1 : a.localeCompare(b),
  );
}

function UpcomingPage() {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <Suspense
        fallback={
          <main className="page-width pb-16 pt-24">
            <div className="mb-8 h-10 w-64 animate-pulse rounded-lg bg-card" />
            <div className="poster-grid">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-card" />
              ))}
            </div>
          </main>
        }
      >
        <UpcomingContent />
      </Suspense>
      <Footer />
    </div>
  );
}

function UpcomingContent() {
  const { data, refetch, isFetching } = useSuspenseQuery(upcomingQ);
  const [liveDay, setLiveDay] = useState(data?.today ?? calendarDay());
  useEffect(() => {
    const update = () => setLiveDay(calendarDay());
    update();
    const timer = window.setInterval(update, 15000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  const [month, setMonth] = useState("");
  if (!data)
    return (
      <main className="page-width min-h-[65vh] pb-16 pt-28">
        <h1 className="text-3xl font-bold">Upcoming Releases</h1>
        <p role="status" className="mt-6 text-muted-foreground">
          The release calendar is temporarily unavailable.
        </p>
        <button
          type="button"
          className="mt-4 font-semibold text-primary"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          {isFetching ? "Refreshing…" : "Refresh calendar"}
        </button>
      </main>
    );
  const upcoming = futureItems(data.items, liveDay);
  const months = [...new Set(upcoming.map((item) => item.releaseDate!.slice(0, 7)))];
  const activeMonth = months.includes(month) ? month : "";
  const groups = groupByDate(upcoming.filter((item) => item.releaseDate!.startsWith(activeMonth)));
  const anticipated = rankReleases(upcoming, data.anticipated, liveDay);

  return (
    <main className="page-width pb-16 pt-24 md:pt-28">
      <h1 className="mb-6 text-3xl font-bold tracking-tight md:mb-9 md:text-5xl">
        Upcoming Releases
      </h1>
      {anticipated.length > 0 && (
        <section aria-labelledby="anticipated" className="mb-10 md:mb-14">
          <h2
            id="anticipated"
            className="mb-4 flex items-center gap-3 text-lg font-bold md:text-2xl"
          >
            <span aria-hidden className="h-5 w-1 -skew-x-[16deg] bg-primary" />
            Most anticipated
          </h2>
          <ol
            className={`grid gap-4 ${anticipated.length > 1 ? "md:grid-cols-2" : "md:max-w-2xl"}`}
          >
            {anticipated.map((item, i) => (
              <Headliner item={item} key={item.id} rank={i + 1} />
            ))}
          </ol>
        </section>
      )}

      <div className="flex flex-col gap-3 border-b border-white/15 pb-3 md:flex-row md:items-center md:justify-between">
        <h2 className="text-xl font-bold md:text-2xl">Release calendar</h2>
        {months.length > 1 && (
          <div
            role="group"
            aria-label="Filter by month"
            className="scrollbar-hide flex gap-1 overflow-x-auto"
          >
            {["", ...months].map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setMonth(key)}
                aria-pressed={activeMonth === key}
                className="shrink-0 rounded-full px-4 py-2.5 text-sm font-semibold text-zinc-300 transition-colors hover:bg-white/10 focus-visible:-outline-offset-2 aria-pressed:bg-primary aria-pressed:text-black"
              >
                {key
                  ? dateLabel(`${key}-01`, {
                      month: "short",
                      ...(key.slice(0, 4) !== liveDay.slice(0, 4) ? { year: "numeric" } : {}),
                    })
                  : "All dates"}
              </button>
            ))}
          </div>
        )}
      </div>
      {groups.length === 0 && (
        <div className="py-20 text-center text-muted-foreground">
          No upcoming releases found right now.
          <button
            className="ml-2 font-semibold text-primary"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Refresh
          </button>
        </div>
      )}
      {groups.map(([key, items]) => (
        <section
          key={key}
          className="grid gap-4 border-b border-white/10 py-6 md:grid-cols-[8rem_1fr] md:py-8 [content-visibility:auto] [contain-intrinsic-size:auto_360px]"
        >
          <h3>
            <time dateTime={key} className="flex items-baseline gap-2 md:flex-col md:gap-1">
              <span className="text-xl font-bold leading-none tracking-tight md:text-3xl">
                {dateLabel(key, { day: "numeric", month: "short" })}
              </span>
              <span className="text-sm font-medium text-zinc-400">
                {Date.parse(key) - Date.parse(liveDay) === 86400000
                  ? "Tomorrow"
                  : dateLabel(key, { weekday: "long" })}
              </span>
            </time>
          </h3>
          <div className="poster-grid min-w-0">
            {items.map((item) => (
              <MovieCard upcoming key={item.id} item={item} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type { Contender } from "@/lib/upcoming";
import { WatchlistButton } from "@/components/WatchlistButton";
import { backdropUrl, posterUrl } from "@/lib/tmdb";
import { CatalogError } from "@/components/CatalogError";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MovieCard } from "@/components/MovieCard";
import type { TmdbItem } from "@/lib/tmdb";
import { getUpcoming, getAnticipated } from "@/lib/tmdb.functions";
import { Suspense, useEffect, useState } from "react";
import { calendarDay, futureItems, rankReleases } from "@/lib/upcoming";

const chartQ = queryOptions({
  queryKey: ["anticipated"],
  queryFn: async ({ client }) => {
    const items = await getAnticipated().catch(() => []);
    return items.length === 4
      ? items
      : (client.getQueryData<Contender[]>(["anticipated"]) ?? items);
  },
  staleTime: 5 * 60_000,
  refetchInterval: 5 * 60_000,
  refetchOnWindowFocus: true,
});
const upcomingQ = queryOptions({
  queryKey: ["upcoming"],
  queryFn: ({ client }) =>
    getUpcoming().catch(
      () => client.getQueryData<Awaited<ReturnType<typeof getUpcoming>>>(["upcoming"]) ?? null,
    ),
  staleTime: 5 * 60_000,
  refetchInterval: 5 * 60_000,
  refetchOnWindowFocus: true,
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
    void context.queryClient.prefetchQuery(chartQ);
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

function Headliner({ item, rank }: { item: Contender; rank: number }) {
  const image = posterUrl(item.posterPath) ?? backdropUrl(item.backdropPath, "w780");
  return (
    <li className="relative isolate overflow-hidden rounded-xl bg-zinc-900 ring-1 ring-white/10 md:rounded-2xl">
      <Link
        to="/title/$mediaType/$id"
        params={{ mediaType: item.mediaType, id: String(item.id) }}
        state={{ titlePreview: item }}
        className="group relative flex aspect-[3/4] min-h-60 flex-col justify-end overflow-hidden p-3 focus-visible:-outline-offset-4 sm:p-5 xl:p-6"
      >
        {image && (
          <img
            alt=""
            src={image}
            srcSet={
              item.posterPath
                ? `${posterUrl(item.posterPath, "w342")} 342w, ${image} 500w`
                : undefined
            }
            sizes="(min-width: 1024px) 23vw, 46vw"
            fetchPriority={rank <= 2 ? "high" : "auto"}
            decoding="async"
            className="absolute inset-0 -z-20 size-full object-cover object-top motion-safe:transition-transform motion-safe:duration-700 motion-safe:group-hover:scale-105"
          />
        )}
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,#060608_2%,rgba(6,6,8,.88)_17%,transparent_62%),linear-gradient(145deg,rgba(0,0,0,.85),transparent_42%)]" />
        <span
          aria-label={`Rank ${rank}`}
          className="absolute top-3 left-3 flex items-end sm:top-5 sm:left-5"
        >
          <span
            aria-hidden
            className="relative font-display text-[clamp(3.6rem,7.2vw,7.5rem)] leading-[.85] font-bold tracking-[-.08em] text-primary italic drop-shadow-[0_4px_12px_#000]"
          >
            <span className="absolute top-1 left-1 -z-10 text-transparent [-webkit-text-stroke:1px_rgba(255,255,255,.85)]">
              {rank}
            </span>
            {rank}
          </span>
        </span>
        {item.market && (
          <span className="mb-1.5 flex items-center gap-2 text-[9px] font-bold tracking-[.15em] text-primary uppercase sm:text-xs">
            <span className="h-0.5 w-4 bg-primary" />
            {item.market === "IN" ? "India" : "Hollywood"}
          </span>
        )}
        <h3 className="line-clamp-2 font-display text-[clamp(1.05rem,1.8vw,1.9rem)] leading-[1.08] font-bold tracking-tight text-balance [overflow-wrap:anywhere]">
          {item.title}
        </h3>
        <time
          dateTime={item.releaseDate!}
          className="mt-2 text-[11px] font-medium text-zinc-300 sm:text-sm"
        >
          {dateLabel(item.releaseDate!, { day: "numeric", month: "short", year: "numeric" })}
        </time>
      </Link>
      <div className="absolute right-1.5 top-1.5 sm:right-3 sm:top-3">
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
  const chart = useQuery(chartQ);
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
  if (!data && !chart.data?.length)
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
  const upcoming = futureItems(data?.items ?? [], liveDay);
  const months = [...new Set(upcoming.map((item) => item.releaseDate!.slice(0, 7)))];
  const activeMonth = months.includes(month) ? month : "";
  const groups = groupByDate(upcoming.filter((item) => item.releaseDate!.startsWith(activeMonth)));
  const freshChart = rankReleases(chart.data ?? [], [], liveDay);
  const ranked =
    freshChart.length === 4
      ? freshChart
      : rankReleases(freshChart, data?.anticipated ?? [], liveDay);
  const fallback = upcoming
    .filter((item) => item.voteAverage > 0)
    .sort((a, b) => b.voteAverage - a.voteAverage || a.id - b.id);
  const anticipated =
    chart.isPending && !ranked.length
      ? []
      : [
          ...ranked,
          ...fallback.filter((item) => !ranked.some((film) => film.id === item.id)),
        ].slice(0, 4);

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
          <p className="-mt-2 mb-4 text-xs text-zinc-400 md:text-sm">
            {ranked.length < anticipated.length
              ? "Limited trend data · Cached TMDB ratings fill open spots"
              : freshChart.length === 4
                ? "India & Hollywood · TMDB popularity plus daily and weekly trends"
                : "Last available TMDB popularity and trends"}
          </p>
          <ol className="grid grid-cols-2 gap-3 md:gap-5 lg:grid-cols-4">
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
          {data ? "No upcoming releases found right now." : "Calendar unavailable."}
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

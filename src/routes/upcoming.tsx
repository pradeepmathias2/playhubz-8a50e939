import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { Contender } from "@/lib/upcoming";
import { WatchlistButton } from "@/components/WatchlistButton";
import { backdropUrl, posterUrl } from "@/lib/tmdb";
import { CatalogError } from "@/components/CatalogError";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MovieCard } from "@/components/MovieCard";
import type { TmdbItem } from "@/lib/tmdb";
import { upcomingQ, chartQ, useCalendar, savedCalendar } from "@/lib/upcoming-queries";
import { useEffect, useState, useRef } from "react";
import { calendarDay, futureItems, rankReleases } from "@/lib/upcoming";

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
    <li className="relative min-w-0">
      <Link
        to="/title/$mediaType/$id"
        params={{ mediaType: item.mediaType, id: String(item.id) }}
        state={{ titlePreview: item }}
        className="premiere-ticket group relative block focus-visible:outline-none"
      >
        <div className="relative isolate flex aspect-[4/5] min-h-48 items-end overflow-hidden bg-zinc-900 p-3 sm:p-5">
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
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,#101113_1%,rgba(11,12,14,.88)_13%,transparent_53%)]" />
          <span
            aria-label={`Rank ${rank}`}
            className="absolute left-0 top-0 flex items-baseline gap-1 bg-primary py-1.5 pl-3 pr-6 font-display text-black [clip-path:polygon(0_0,100%_0,75%_100%,0_100%)] sm:pl-4 sm:pr-9"
          >
            <span aria-hidden className="text-xs font-bold sm:text-base">
              #
            </span>
            <span
              aria-hidden
              className="text-[clamp(2rem,3.8vw,4rem)] leading-none font-bold tracking-tighter italic"
            >
              {rank}
            </span>
          </span>
          <h3 className="line-clamp-3 font-display text-[clamp(1.05rem,1.7vw,1.85rem)] leading-[1.1] font-bold tracking-tight text-balance [overflow-wrap:anywhere]">
            {item.title}
          </h3>
        </div>
        <div className="ticket-stub flex items-center justify-between gap-2 bg-[#191b1d] px-4 sm:px-6">
          <time
            dateTime={item.releaseDate!}
            className="shrink-0 font-mono text-[11px] font-semibold tracking-wide text-primary uppercase sm:text-sm"
          >
            {dateLabel(item.releaseDate!, { day: "2-digit", month: "short", year: "numeric" })}
          </time>
          <span aria-hidden className="ticket-bars" />
        </div>
      </Link>
      <div className="absolute right-2 top-2 sm:right-4 sm:top-4">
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
      <UpcomingContent />
      <Footer />
    </div>
  );
}

function UpcomingContent() {
  const chart = useQuery(chartQ);
  const calendar = useCalendar();
  const { isFetching, refetch } = calendar;
  const [saved, setSaved] = useState<ReturnType<typeof savedCalendar>>();
  useEffect(() => {
    if (!calendar.data) setSaved(savedCalendar());
  }, [calendar.data]);
  const data = calendar.data ?? saved;
  const [liveDay, setLiveDay] = useState(calendarDay);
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
  if (!data && !chart.data?.length && !calendar.isPending && !chart.isPending)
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
          onClick={() => {
            void refetch();
            void chart.refetch();
          }}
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
      {!data && isFetching && (
        <div role="status" aria-label="Loading releases" className="poster-grid mt-6">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-card" />
          ))}
        </div>
      )}
      {groups.length === 0 && !isFetching && (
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
      <ReleaseDates key={activeMonth} groups={groups} liveDay={liveDay} />
    </main>
  );
}

// Mount a few days first. The full month index is always available, even
// when the rest of the calendar contains hundreds of posters.
function ReleaseDates({ groups, liveDay }: { groups: [string, TmdbItem[]][]; liveDay: string }) {
  const [limit, setLimit] = useState(8);
  const more = useRef<HTMLButtonElement>(null);
  const hasMore = limit < groups.length;
  useEffect(() => {
    if (!more.current || !hasMore || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setLimit((n) => n + 8);
      },
      { rootMargin: "1000px 0px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [limit, hasMore]);
  return (
    <>
      {groups.slice(0, limit).map(([key, items]) => (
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
      {hasMore && (
        <button
          ref={more}
          type="button"
          onClick={() => setLimit((n) => n + 8)}
          className="block mx-auto py-6 font-semibold text-primary"
        >
          Show more dates
        </button>
      )}
    </>
  );
}

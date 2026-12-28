import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQueries, useQueryClient } from "@tanstack/react-query";
import { startTransition, useEffect, useRef, useState } from "react";
import { calendarDay, released } from "@/lib/upcoming";
import { upcomingQ, useCalendar } from "@/lib/upcoming-queries";
import { highlights } from "@/lib/catalog";
import { CatalogError } from "@/components/CatalogError";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { HeroCarousel } from "@/components/HeroCarousel";
import { ContentRow, ContentRowSkeleton } from "@/components/ContentRow";
import { Top10Row } from "@/components/Top10Row";
import { ServiceRow } from "@/components/ServiceRow";
import { UniverseRow } from "@/components/UniverseRow";
import { ContinueWatchingRow } from "@/components/ContinueWatchingRow";
import { GENRE_ROWS, dedupeAgainst, posterUrl, backdropSrcSet, backdropUrl } from "@/lib/tmdb";
import type { TmdbItem } from "@/lib/tmdb";
import {
  getTrending,
  getPopular,
  getTopRated,
  getNowPlaying,
  getByGenre,
  getBollywood,
  getTopWeek,
} from "@/lib/tmdb.functions";

// Resolve failed shelves to a serializable sentinel. A rejected pending SSR
// promise otherwise reaches the browser before the route can observe it.
function shelf(key: (string | number)[], fetchItems: () => Promise<TmdbItem[]>, ttl = 5 * 60_000) {
  return queryOptions({
    queryKey: key,
    queryFn: ({ client }) => fetchItems().catch(() => client.getQueryData<TmdbItem[]>(key) ?? null),
    staleTime: (query) => (query.state.data === null ? 30_000 : ttl),
  });
}
const trendingQ = shelf(["trending"], () => getTrending());
const popularQ = shelf(["popular"], () => getPopular());
const topRatedQ = shelf(["topRated"], () => getTopRated());
const nowPlayingQ = shelf(["nowPlaying"], () => getNowPlaying());
const bollywoodQ = shelf(["bollywood"], () => getBollywood());
const topWeekQ = shelf(["topWeek"], () => getTopWeek(), 60 * 60_000);
const genreQ = (genreId: number) =>
  shelf(["genre", genreId], () => getByGenre({ data: { genreId } }));

const homeRows = [
  { title: "Trending Now", query: trendingQ },
  { title: "Bollywood & Hindi", query: bollywoodQ },
  { title: "Popular Movies", query: popularQ },
  { title: "New Releases", query: nowPlayingQ },
  { title: "Top Rated", query: topRatedQ },
  ...GENRE_ROWS.map((g) => ({ title: g.name, query: genreQ(g.id) })),
];

const shelves = [topWeekQ, trendingQ];

type CalendarSnapshot = { items: TmdbItem[]; anticipated: TmdbItem[] };

function homeItems(
  items: TmdbItem[] | null | undefined,
  calendarData: CalendarSnapshot | null | undefined,
  today: string,
) {
  if (items == null) return items;
  const pending = new Set(
    [...(calendarData?.items ?? []), ...(calendarData?.anticipated ?? [])]
      .filter((i) => i.releaseDate && i.releaseDate > today)
      .map((i) => i.id),
  );
  return items.filter(
    (item) =>
      released(item, today, pending) &&
      (calendarData !== undefined ||
        item.mediaType === "tv" ||
        item.releaseDate!.slice(0, 4) < today.slice(0, 4)),
  );
}

// Keep the first browser render identical to SSR. The loader snapshots the
// query state; live queries take over only after hydration.
function homeOpening(
  trendingData: TmdbItem[] | null | undefined,
  calendarData: CalendarSnapshot | null | undefined,
  today: string,
) {
  const trending = homeItems(trendingData, calendarData, today);
  const lead = trendingData?.find((item) => released(item, today));
  return (
    trendingData === undefined ||
    (calendarData === undefined &&
      (!trending?.length || !!(lead && lead.id !== trending?.[0]?.id)))
  );
}

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(upcomingQ);
    void context.queryClient.prefetchQuery(trendingQ);
    void context.queryClient.ensureQueryData(topWeekQ).catch(() => undefined);
    // Never hold a client transition (or the first audio attempt) on TMDB.
    const today = calendarDay();
    const trending = context.queryClient.getQueryData<TmdbItem[] | null>(trendingQ.queryKey);
    const calendar = context.queryClient.getQueryData<CalendarSnapshot | null>(upcomingQ.queryKey);
    const chart = context.queryClient.getQueryData<TmdbItem[] | null>(topWeekQ.queryKey);
    const first = trending?.find((item) => released(item, today));
    const path = first ? first.backdropPath || first.posterPath : null;
    return {
      today,
      initialWaiting: homeOpening(trending, calendar, today),
      initialChartItems: homeItems(chart, calendar, today),
      hero: backdropUrl(path, "w1280"),
      heroSet: backdropSrcSet(path),
    };
  },
  head: ({ loaderData }) => {
    const title = "PlayHub — Discover Movies & TV Shows, Ratings and Upcoming Releases";
    const description =
      "Browse trending Hollywood, Bollywood, South Indian and Japanese movies and TV shows, see community ratings, save a watchlist and track upcoming releases.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { property: "og:url", content: "https://playhubz.lovable.app/" },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "PlayHub" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [
        { rel: "canonical", href: "https://playhubz.lovable.app/" },
        ...(loaderData?.hero
          ? [
              {
                rel: "preload",
                as: "image",
                href: loaderData.hero,
                imageSrcSet: loaderData.heroSet,
                imageSizes: "100vw",
                fetchPriority: "high" as const,
              },
            ]
          : []),
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: "PlayHub",
            alternateName: ["PlayHubz", "PlayHub Movies"],
            url: "https://playhubz.lovable.app/",
            potentialAction: {
              "@type": "SearchAction",
              target: "https://playhubz.lovable.app/search?q={search_term_string}",
              "query-input": "required name=search_term_string",
            },
          }),
        },
      ],
    };
  },
  errorComponent: CatalogError,
  notFoundComponent: () => <div className="p-8 text-foreground">Page not found.</div>,
  component: Index,
});

function Index() {
  // Subscribe only to first-screen data here so deeper shelves cannot re-render the hero.
  const [chart, trendingQuery] = useQueries({ queries: shelves });
  const loaderData = Route.useLoaderData();
  const [today, setToday] = useState(loaderData.today);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    const update = () => setToday(calendarDay());
    update();
    const timer = window.setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  const calendar = useCalendar();
  useEffect(() => {
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection;
    const posters = calendar.data?.anticipated;
    if (!posters?.length || connection?.saveData || connection?.effectiveType?.includes("2g"))
      return;
    // Warm the first two ticket images only after the home shelves get priority.
    const timer = window.setTimeout(() => {
      for (const { posterPath } of posters.slice(0, 2)) {
        if (!posterPath) continue;
        const image = new Image();
        image.fetchPriority = "low";
        image.sizes = "(min-width: 1024px) 23vw, 46vw";
        image.srcset = `${posterUrl(posterPath, "w342")} 342w, ${posterUrl(posterPath)} 500w`;
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [calendar.data]);
  const pending = new Set(
    [...(calendar.data?.items ?? []), ...(calendar.data?.anticipated ?? [])]
      .filter((i) => i.releaseDate && i.releaseDate > today)
      .map((i) => i.id),
  );
  const eligible = (item: TmdbItem) =>
    released(item, today, pending) &&
    (!calendar.isPending ||
      item.mediaType === "tv" ||
      item.releaseDate!.slice(0, 4) < today.slice(0, 4));
  const trending = trendingQuery.data?.filter(eligible);
  // Never render an unrelated backup film while the live list is in flight.
  // When the lead needs a release check, keep its space until the check completes.
  const lead = trendingQuery.data?.find((item) => released(item, today));
  const waiting = hydrated
    ? trendingQuery.isPending ||
      (calendar.isPending && (!trending?.length || (lead && lead.id !== trending[0].id)))
    : loaderData.initialWaiting;
  const chartItems = hydrated ? chart.data?.filter(eligible) : loaderData.initialChartItems;
  const chartPending = hydrated ? chart.isPending : chartItems === undefined;
  // Fetch the likely backdrop while release eligibility resolves. Only the
  // checked hero can be shown, and the browser reuses the matching image.
  const candidate = waiting && lead ? lead.backdropPath || lead.posterPath : null;
  return (
    <div className="min-h-screen bg-background">
      {candidate && (
        <link
          rel="preload"
          as="image"
          href={backdropUrl(candidate) ?? undefined}
          imageSrcSet={backdropSrcSet(candidate)}
          imageSizes="100vw"
          fetchPriority="high"
        />
      )}
      <Navbar />
      <main data-playhub-home aria-busy={!!waiting}>
        {waiting ? (
          <section className="home-opening" role="status" aria-label="Loading PlayHub" />
        ) : (
          <HeroCarousel items={trending?.length ? trending : highlights.filter(eligible)} />
        )}
        <h1 className="sr-only">PlayHub movies and TV shows</h1>
        <div className="home-rows relative z-10 mx-auto max-w-[1600px] space-y-2">
          {!calendar.isPending && <ContinueWatchingRow today={today} pending={pending} />}
          {chartItems ? (
            <Top10Row items={chartItems.slice(0, 10)} />
          ) : (
            chartPending && <ContentRowSkeleton title="Top 10 This Week" />
          )}
          <ServiceRow />
          <UniverseRow />
          {!waiting && <MoreRows eligible={eligible} chart={chart} />}
        </div>
      </main>
      <Footer />
    </div>
  );
}

// Fetch a few shelves ahead of scrolling. Keep mounted rows for fast back navigation.
function MoreRows({
  eligible,
  chart,
}: {
  eligible: (item: TmdbItem) => boolean;
  chart: import("@tanstack/react-query").UseQueryResult<TmdbItem[] | null>;
}) {
  const client = useQueryClient();
  const [count, setCount] = useState(() => {
    // On returning from a title, restore already-loaded shelves before scroll restoration.
    const firstMissing = homeRows.findIndex(
      (row) => client.getQueryData(row.query.queryKey) === undefined,
    );
    return firstMissing < 0 ? homeRows.length : Math.max(1, firstMissing);
  });
  const marker = useRef<HTMLDivElement>(null);
  const rows = useQueries({ queries: homeRows.slice(0, count).map((row) => row.query) });
  const seen = new Set<string>();
  useEffect(() => {
    if (!marker.current || count >= homeRows.length) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        startTransition(() => setCount(Math.min(count + 3, homeRows.length)));
      },
      { rootMargin: "1100px 0px" },
    );
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [count]);
  const missing = [chart, ...rows].filter((q) => q.data === null || (q.isError && !q.data));
  const retry = () => {
    for (const row of missing) void row.refetch();
  };
  return (
    <>
      {rows.map((query, i) => {
        const title = homeRows[i].title;
        if (query.isPending) return <ContentRowSkeleton key={title} title={title} />;
        const items = dedupeAgainst(seen, query.data?.filter(eligible) ?? []);
        return <ContentRow key={title} title={title} items={items} />;
      })}
      {count < homeRows.length && <div ref={marker} aria-hidden="true" className="h-px" />}
      {missing.length > 0 && (
        <div
          className="page-width flex items-center gap-3 py-6 text-sm text-muted-foreground"
          role="status"
        >
          Some live lists are unavailable.
          <button
            disabled={missing.some((q) => q.isFetching)}
            className="py-2 font-semibold text-primary disabled:opacity-50"
            onClick={retry}
          >
            Retry
          </button>
        </div>
      )}
    </>
  );
}

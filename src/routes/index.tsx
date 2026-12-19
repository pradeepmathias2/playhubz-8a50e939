import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQueries } from "@tanstack/react-query";
import { highlights } from "@/lib/catalog";
import { CatalogError } from "@/components/CatalogError";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { HeroCarousel } from "@/components/HeroCarousel";
import { ContentRow, ContentRowSkeleton } from "@/components/ContentRow";
import { Top10Row } from "@/components/Top10Row";
import { UniverseRow } from "@/components/UniverseRow";
import { ContinueWatchingRow } from "@/components/ContinueWatchingRow";
import { GENRE_ROWS, dedupeAgainst, backdropSrcSet, backdropUrl } from "@/lib/tmdb";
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

const shelves = [topWeekQ, ...homeRows.map((row) => row.query)];

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  loader: async ({ context }) => {
    for (const row of homeRows) {
      void context.queryClient.ensureQueryData(row.query).catch(() => undefined);
    }
    void context.queryClient.ensureQueryData(topWeekQ).catch(() => undefined);
    // Wait only for the slideshow list so the first slide arrives with the page.
    const trending = await context.queryClient
      .ensureQueryData(trendingQ)
      .catch(() => [] as TmdbItem[]);
    const first = trending?.[0] ?? highlights[0];
    const path = first ? first.backdropPath || first.posterPath : null;
    return {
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
  // Observe all rows separately. A failed query must neither throw out of the
  // route nor leave an empty gap blocking the rows after it.
  const [chart, ...rows] = useQueries({ queries: shelves });
  const seen = new Set<string>();
  const trending = rows[0].data;
  const missing = [chart, ...rows].filter((q) => q.data === null || (q.isError && !q.data));
  const retry = () => {
    for (const row of missing) void row.refetch();
  };
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main>
        <HeroCarousel items={trending?.length ? trending : highlights} />
        <h1 className="sr-only">PlayHub movies and TV shows</h1>
        <div className="relative z-10 mx-auto max-w-[1600px] space-y-2">
          <ContinueWatchingRow />
          {chart.data ? (
            <Top10Row items={chart.data} />
          ) : (
            chart.isPending && <ContentRowSkeleton title="Top 10 This Week" />
          )}
          <UniverseRow />
          {rows.map((query, i) => {
            const title = homeRows[i].title;
            if (query.isPending) return <ContentRowSkeleton key={title} title={title} />;
            const items = dedupeAgainst(seen, query.data ?? []);
            return <ContentRow key={title} title={title} items={items} priority={i === 0} />;
          })}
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
        </div>
      </main>
      <Footer />
    </div>
  );
}

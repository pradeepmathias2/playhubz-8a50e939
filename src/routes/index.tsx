import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Suspense } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { HeroCarousel } from "@/components/HeroCarousel";
import { ContentRow, ContentRowSkeleton } from "@/components/ContentRow";
import { ContinueWatchingRow } from "@/components/ContinueWatchingRow";
import { GENRE_ROWS, dedupeAgainst } from "@/lib/tmdb";
import type { TmdbItem } from "@/lib/tmdb";
import {
  getTrending,
  getPopular,
  getTopRated,
  getNowPlaying,
  getByGenre,
  getBollywood,
} from "@/lib/tmdb.functions";

const trendingQ = queryOptions<TmdbItem[], Error, TmdbItem[], (string | number)[]>({ queryKey: ["trending"], queryFn: () => getTrending() });
const popularQ = queryOptions<TmdbItem[], Error, TmdbItem[], (string | number)[]>({ queryKey: ["popular"], queryFn: () => getPopular() });
const topRatedQ = queryOptions<TmdbItem[], Error, TmdbItem[], (string | number)[]>({ queryKey: ["topRated"], queryFn: () => getTopRated() });
const nowPlayingQ = queryOptions<TmdbItem[], Error, TmdbItem[], (string | number)[]>({ queryKey: ["nowPlaying"], queryFn: () => getNowPlaying() });
const bollywoodQ = queryOptions<TmdbItem[], Error, TmdbItem[], (string | number)[]>({ queryKey: ["bollywood"], queryFn: () => getBollywood() });
const genreQ = (genreId: number) =>
  queryOptions<TmdbItem[], Error, TmdbItem[], (string | number)[]>({ queryKey: ["genre", genreId], queryFn: () => getByGenre({ data: { genreId } }) });

const homeRows = [
  { title: "Trending Now", query: trendingQ },
  { title: "Bollywood & Hindi", query: bollywoodQ },
  { title: "Popular Movies", query: popularQ },
  { title: "New Releases", query: nowPlayingQ },
  { title: "Top Rated", query: topRatedQ },
  ...GENRE_ROWS.map(g => ({ title: g.name, query: genreQ(g.id) })),
];

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "PlayHub — Premium Movies & TV Streaming" },
      {
        name: "description",
        content:
          "Stream trending movies and TV shows on PlayHub. A premium cinematic experience with curated rows, search, and AI recommendations.",
      },
      { property: "og:title", content: "PlayHub — Premium Movies & TV Streaming" },
      { property: "og:description", content: "Discover and stream trending movies and shows on PlayHub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => {
    for (const row of homeRows) {
      void context.queryClient.ensureQueryData(row.query).catch(() => undefined);
    }
  },
  errorComponent: () => <div role="alert" className="p-8 text-foreground">Couldn't load PlayHub. Please refresh.</div>,
  notFoundComponent: () => <div className="p-8 text-foreground">Page not found.</div>,
  component: Index,
});

function HeroSection() {
  const { data } = useSuspenseQuery(trendingQ);
  return <HeroCarousel items={data} />;
}

function OrderedRows({ index, seen }: { index: number; seen: Set<string> }) {
  const row = homeRows[index];
  const { data } = useSuspenseQuery(row.query);
  const nextSeen = new Set(seen);
  const items = dedupeAgainst(nextSeen, data);
  return (
    <>
      <ContentRow title={row.title} items={items} priority={index === 0} />
      {index + 1 < homeRows.length && (
        <Suspense fallback={<ContentRowSkeleton title={homeRows[index + 1].title} />}>
          <OrderedRows index={index + 1} seen={nextSeen} />
        </Suspense>
      )}
    </>
  );
}

function Index() {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main>
        <Suspense fallback={<div className="h-[78vh] animate-pulse bg-card" />}>
          <HeroSection />
        </Suspense>
        <section className="relative z-10 mx-auto max-w-[1600px] px-4 pt-6 md:px-8">
          <h1 className="text-xl font-bold text-foreground md:text-2xl">
            PlayHub: discover and watch movies and TV shows
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground md:text-base">
            Browse trending films, popular series, Hollywood, Bollywood, South Indian and Japanese picks, see
            community ratings, track upcoming releases and save titles to your watchlist.
          </p>
        </section>
        <div className="relative z-10">
          <Suspense
            fallback={
              <div className="space-y-2 pt-4">
                <ContentRowSkeleton title="Trending Now" />
                <ContentRowSkeleton title="Popular Movies" />
              </div>
            }
          >
            <div className="space-y-2">
              <ContinueWatchingRow />
              <OrderedRows index={0} seen={new Set()} />
            </div>
          </Suspense>
        </div>
      </main>
      <Footer />
    </div>
  );
}

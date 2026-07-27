import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Suspense } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { HeroCarousel } from "@/components/HeroCarousel";
import { ContentRow, ContentRowSkeleton } from "@/components/ContentRow";
import { ContinueWatchingRow } from "@/components/ContinueWatchingRow";
import { GENRE_ROWS, dedupeAgainst } from "@/lib/tmdb";
import {
  getTrending,
  getPopular,
  getTopRated,
  getNowPlaying,
  getByGenre,
  getBollywood,
} from "@/lib/tmdb.functions";

const trendingQ = queryOptions({ queryKey: ["trending"], queryFn: () => getTrending() });
const popularQ = queryOptions({ queryKey: ["popular"], queryFn: () => getPopular() });
const topRatedQ = queryOptions({ queryKey: ["topRated"], queryFn: () => getTopRated() });
const nowPlayingQ = queryOptions({ queryKey: ["nowPlaying"], queryFn: () => getNowPlaying() });
const bollywoodQ = queryOptions({ queryKey: ["bollywood"], queryFn: () => getBollywood() });
const genreQ = (genreId: number) =>
  queryOptions({ queryKey: ["genre", genreId], queryFn: () => getByGenre({ data: { genreId } }) });

export const Route = createFileRoute("/")({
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
    ],
  }),
  loader: ({ context }) => {
    context.queryClient.ensureQueryData(trendingQ);
    context.queryClient.ensureQueryData(popularQ);
  },
  component: Index,
});

function HeroSection() {
  const { data } = useSuspenseQuery(trendingQ);
  return <HeroCarousel items={data} />;
}

function Rows() {
  const trending = useSuspenseQuery(trendingQ).data;
  const popular = useSuspenseQuery(popularQ).data;
  const nowPlaying = useSuspenseQuery(nowPlayingQ).data;
  const topRated = useSuspenseQuery(topRatedQ).data;
  const bollywood = useSuspenseQuery(bollywoodQ).data;
  const genreLists = GENRE_ROWS.map((g) => ({
    ...g,
    items: useSuspenseQuery(genreQ(g.id)).data,
  }));

  // Walk rows top-to-bottom, keeping each title in only the first row it appears in.
  const seen = new Set<string>();
  const rows = [
    { title: "Trending Now", items: dedupeAgainst(seen, trending) },
    { title: "Bollywood & Hindi", items: dedupeAgainst(seen, bollywood) },
    { title: "Popular Movies", items: dedupeAgainst(seen, popular) },
    { title: "New Releases", items: dedupeAgainst(seen, nowPlaying) },
    { title: "Top Rated", items: dedupeAgainst(seen, topRated) },
    ...genreLists.map((g) => ({ title: g.name, items: dedupeAgainst(seen, g.items) })),
  ].filter((r) => r.items.length > 0);

  return (
    <div className="space-y-2">
      <ContinueWatchingRow />
      {rows.map((r) => (
        <ContentRow key={r.title} title={r.title} items={r.items} />
      ))}
    </div>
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
        <div className="relative z-10 -mt-16">
          <Suspense
            fallback={
              <div className="space-y-2 pt-4">
                <ContentRowSkeleton title="Trending Now" />
                <ContentRowSkeleton title="Popular Movies" />
              </div>
            }
          >
            <Rows />
          </Suspense>
        </div>
      </main>
      <Footer />
    </div>
  );
}

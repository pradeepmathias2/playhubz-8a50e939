import { useState, useMemo } from "react";
import type { TmdbItem } from "@/lib/tmdb";
import { createFileRoute } from "@tanstack/react-router";
import { cachedMatches } from "@/lib/search-cache";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { SearchX, Loader2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MovieCard } from "@/components/MovieCard";
import { searchContent } from "@/lib/tmdb.functions";

const searchSchema = z.object({ q: z.string().optional().default("") });

export const Route = createFileRoute("/search")({
  staticData: { sitemap: true },
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Search · PlayHub" },
      { name: "description", content: "Search movies and TV shows on PlayHub." },
      { property: "og:title", content: "Search · PlayHub" },
      { property: "og:description", content: "Find your next movie or TV show on PlayHub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SearchPage,
});

function SearchPage() {
  const { q } = Route.useSearch();
  const query = q.trim();

  const {
    data: res,
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["search", query],
    queryFn: () => searchContent({ data: { query } }),
    enabled: query.length > 0,
    staleTime: 5 * 60_000,
  });
  const client = useQueryClient();
  const data = useMemo(() => {
    const live = res?.results ?? [];
    const local = cachedMatches(client, query, live, 40);
    if (!local.length) return res?.results;
    const ids = new Set(local.map((i) => i.mediaType + i.id));
    return local.concat(live.filter((i) => !ids.has(i.mediaType + i.id)));
  }, [res, query, client]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="page-width pb-16 pt-24">
        <h1 className="text-2xl font-bold text-foreground md:text-3xl [overflow-wrap:anywhere]">
          {query ? (
            <>
              Results for <span className="text-gradient">“{query}”</span>
            </>
          ) : (
            "Search movies and TV shows"
          )}
        </h1>
        {res?.limited && (
          <p className="mt-3 text-sm text-muted-foreground" role="status">
            Live search is unavailable. Showing matches from PlayHub’s saved catalog.
          </p>
        )}
        {res?.correctedTo && (
          <p className="mt-2 text-sm text-muted-foreground">
            Showing results for{" "}
            <span className="font-semibold text-foreground">{res.correctedTo}</span>
          </p>
        )}

        {!query && (
          <p className="mt-4 max-w-2xl text-muted-foreground">
            Find any film or series by title using the search bar above. Results show posters,
            release years and ratings, and each title opens a page with its story, cast, community
            votes and where to watch.
          </p>
        )}

        {query && isFetching && !data && (
          <div className="mt-16 flex justify-center text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        )}

        {isError && !data && !isFetching && (
          <div role="alert" className="mt-16 text-center">
            <p>Search is temporarily unavailable.</p>
            <button
              type="button"
              className="mt-4 rounded-full bg-primary px-5 py-3 text-sm font-bold text-black"
              onClick={() => void refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {query && !isFetching && data && data.length === 0 && (
          <div className="mt-16 flex flex-col items-center gap-3 text-muted-foreground">
            <SearchX className="h-10 w-10" />
            <p>No results found. Try a different search.</p>
          </div>
        )}

        {data && data.length > 0 && <SearchResults key={query} items={data} />}
      </main>
      <Footer />
    </div>
  );
}

const filters = [
  { type: "all", label: "All" },
  { type: "movie", label: "Movies" },
  { type: "tv", label: "Series" },
] as const;

function SearchResults({ items }: { items: TmdbItem[] }) {
  const [filter, setFilter] = useState<"all" | "movie" | "tv">("all");
  const visible = filter === "all" ? items : items.filter((item) => item.mediaType === filter);
  return (
    <>
      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter results">
        {filters.map(({ type, label }) => {
          const count =
            type === "all" ? items.length : items.filter((item) => item.mediaType === type).length;
          return (
            <button
              key={type}
              type="button"
              disabled={!count}
              aria-pressed={filter === type}
              onClick={() => setFilter(type)}
              className="rounded-full border border-white/15 px-3 py-2.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-50 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-black sm:px-5"
            >
              {label} <span className="ml-1 text-xs opacity-75">{count}</span>
            </button>
          );
        })}
      </div>
      <div className="poster-grid mt-6">
        {visible.map((item, i) => (
          <MovieCard key={`${item.mediaType}-${item.id}`} item={item} priority={i < 4} />
        ))}
      </div>
    </>
  );
}

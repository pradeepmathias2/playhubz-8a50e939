import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { infiniteQueryOptions, useInfiniteQuery } from "@tanstack/react-query";
import { useState, type CSSProperties } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MovieCard } from "@/components/MovieCard";
import { getServicePage } from "@/lib/tmdb.functions";
import { dedupeAgainst } from "@/lib/tmdb";
import { getService, marketFor, regions, type Region } from "@/lib/services";
import { ArrowLeft } from "lucide-react";

function catalog(slug: string, region: Region, type: "movie" | "tv") {
  return infiniteQueryOptions({
    queryKey: ["service", slug, region, type],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => getServicePage({ data: { slug, region, type, page: pageParam } }),
    getNextPageParam: (last, _, page) => (last.more ? page + 1 : undefined),
    staleTime: 10 * 60_000,
    retry: 1,
  });
}
export const Route = createFileRoute("/streaming/$slug")({
  staticData: { sitemap: false },
  validateSearch: (q: Record<string, unknown>): { region?: Region } => ({
    region: q.region === "US" || q.region === "IN" ? q.region : undefined,
  }),
  loaderDeps: ({ search }) => ({ region: search.region }),
  loader: ({ context, params, deps }) => {
    const service = getService(params.slug);
    if (!service) throw notFound();
    const region = marketFor(service, deps.region);
    for (const type of ["movie", "tv"] as const)
      void context.queryClient.prefetchInfiniteQuery(catalog(service.slug, region, type));
    return { service, region };
  },
  head: ({ params }) => ({
    meta: [
      { title: (getService(params.slug)?.name ?? "Streaming") + " movies and series · PlayHub" },
    ],
  }),
  component: Platform,
});
const tabs = { all: "All", movie: "Movies", tv: "Series" } as const;
function Platform() {
  const { service, region } = Route.useLoaderData();
  const { slug, name } = service;
  const [tab, setTab] = useState<keyof typeof tabs>("all");
  const movies = useInfiniteQuery(catalog(slug, region, "movie"));
  const shows = useInfiniteQuery(catalog(slug, region, "tv"));
  const selected = tab === "all" ? [movies, shows] : [tab === "movie" ? movies : shows];
  const seen = new Set<string>();
  const lists = selected.map((q) => q.data?.pages.flatMap((p) => p.items) ?? []);
  const items = dedupeAgainst(
    seen,
    Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, i) =>
      lists.flatMap((l) => (l[i] ? [l[i]] : [])),
    ).flat(),
  );
  const loading = selected.some((q) => q.isFetching);
  const errors = selected.filter((q) => q.isError);
  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="platform-page pb-16" style={{ "--tint": service.color } as CSSProperties}>
        <div className="page-width pt-24 md:pt-32">
          <Link
            to="/"
            className="inline-flex gap-2 items-center text-sm font-semibold text-white/75 hover:text-white"
          >
            <ArrowLeft size={16} />
            Home
          </Link>
          <div className="mt-7 flex flex-wrap gap-6 items-center justify-between">
            <h1>
              <img alt={name} src={"/services/" + service.art} className={"service-logo " + slug} />
            </h1>
            <div className="flex items-center gap-2 text-sm" aria-label="Catalogue region">
              {(Object.keys(service.ids) as Region[]).map((r) => (
                <Link
                  key={r}
                  to="/streaming/$slug"
                  params={{ slug }}
                  search={{ region: r }}
                  aria-pressed={region === r}
                  className="rounded-full border border-white/15 px-4 py-2 aria-pressed:bg-white/15"
                >
                  {regions[r]}
                </Link>
              ))}
            </div>
          </div>
          <div role="group" aria-label="Filter titles" className="mt-8 mb-6 flex gap-2">
            {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
              <button
                key={k}
                data-tv-initial={k === tab || undefined}
                aria-pressed={tab === k}
                onClick={() => setTab(k)}
                className="rounded-full px-5 py-2.5 text-sm font-bold bg-white/10 hover:bg-white/15 aria-pressed:bg-primary aria-pressed:text-black"
              >
                {tabs[k]}
              </button>
            ))}
          </div>
          <div className="poster-grid" aria-busy={loading}>
            {items.map((item, i) => (
              <MovieCard item={item} key={item.mediaType + item.id} priority={i < 4} />
            ))}
            {!items.length &&
              loading &&
              Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="aspect-[2/3] rounded-xl bg-muted" />
              ))}
          </div>
          <div className="my-8 text-center" role="status">
            {errors.length > 0 ? (
              <button
                className="rounded-full bg-white/10 px-5 py-3"
                disabled={loading}
                onClick={() =>
                  errors.forEach(
                    (q) => void (q.isFetchNextPageError ? q.fetchNextPage() : q.refetch()),
                  )
                }
              >
                Couldn’t load some titles · Retry
              </button>
            ) : selected.some((q) => q.hasNextPage) ? (
              <button
                disabled={loading}
                className="rounded-full bg-white/10 px-6 py-3 font-bold hover:bg-white/15"
                onClick={() =>
                  selected.forEach((q) => {
                    if (q.hasNextPage) void q.fetchNextPage();
                  })
                }
              >
                {loading ? "Loading…" : "Load more"}
              </button>
            ) : !loading && !items.length ? (
              "No titles available in this region."
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            Streaming availability in {regions[region]} provided by JustWatch via TMDB.
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

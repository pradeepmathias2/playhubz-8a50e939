import { createFileRoute, Link, useLocation, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { Play, Star, ArrowLeft, Clapperboard } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { preloadTheatre, createRoom } from "@/lib/theatre";
import { WatchlistButton } from "@/components/WatchlistButton";
import { CatalogError } from "@/components/CatalogError";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ContentRow } from "@/components/ContentRow";
import { usePlayer } from "@/components/player/PlayerProvider";
import { RatingMeter } from "@/components/RatingMeter";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { previewDetails } from "@/lib/catalog";
import { getDetails, getSeasonEpisodes } from "@/lib/tmdb.functions";
import {
  backdropSrcSet,
  backdropUrl,
  posterUrl,
  profileUrl,
  yearOf,
  type TmdbDetails,
} from "@/lib/tmdb";

const paramsSchema = z.object({ mediaType: z.enum(["movie", "tv"]), id: z.coerce.number() });

const detailsQ = (id: number, mediaType: "movie" | "tv") =>
  queryOptions({
    queryKey: ["details", mediaType, id],
    queryFn: () => getDetails({ data: { id, mediaType } }),
  });

export const Route = createFileRoute("/title/$mediaType/$id")({
  staticData: { sitemap: false },
  loader: ({ context, params }) => {
    const { mediaType, id } = paramsSchema.parse(params);
    const q = detailsQ(id, mediaType);
    // Server: wait so the page title/preview card are correct. Browser: navigate instantly,
    // show the skeleton and let the details stream in.
    if (typeof window === "undefined") return context.queryClient.ensureQueryData(q);
    const cached = context.queryClient.getQueryData(q.queryKey);
    if (!cached) void context.queryClient.prefetchQuery(q);
    return cached;
  },
  pendingComponent: TitleSkeleton,
  head: ({ loaderData, params }) => {
    const kind = params.mediaType === "tv" ? "TV show" : "movie";
    const url = `https://playhubz.lovable.app/title/${params.mediaType}/${params.id}`;
    const year = loaderData?.releaseDate ? ` (${String(loaderData.releaseDate).slice(0, 4)})` : "";
    const title = loaderData
      ? `${loaderData.title}${year} — ${kind === "movie" ? "Movie" : "TV Show"} Details & Ratings | PlayHub`
      : `${kind === "movie" ? "Movie" : "TV Show"} #${params.id} — Details & Ratings | PlayHub`;
    const overview = loaderData?.overview?.trim();
    const description = overview
      ? overview.length > 155
        ? `${overview.slice(0, 152).trimEnd()}…`
        : overview
      : `Story, cast and community ratings for this ${kind} on PlayHub.`;
    const image = backdropUrl(loaderData?.backdropPath || loaderData?.posterPath || null, "w1280");
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { property: "og:url", content: url },
        {
          property: "og:type",
          content: params.mediaType === "tv" ? "video.tv_show" : "video.movie",
        },
        { name: "twitter:card", content: "summary_large_image" },
        ...(image
          ? [
              { property: "og:image", content: image },
              { name: "twitter:image", content: image },
            ]
          : []),
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  errorComponent: CatalogError,
  notFoundComponent: () => (
    <div className="grid min-h-screen place-items-center bg-background text-foreground">
      Title not found.
    </div>
  ),
  component: TitlePage,
});

function TitleSkeleton() {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pt-28 md:flex-row md:px-8">
        <div className="aspect-[2/3] w-48 shrink-0 animate-pulse rounded-xl bg-muted md:w-64" />
        <div className="flex-1 space-y-4">
          <div className="h-10 w-2/3 animate-pulse rounded bg-muted" />
          <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
          <div className="h-24 w-full animate-pulse rounded bg-muted" />
          <div className="h-12 w-64 animate-pulse rounded-full bg-muted" />
        </div>
      </div>
    </div>
  );
}

function TitlePage() {
  const { mediaType, id } = paramsSchema.parse(Route.useParams());
  const preview = useLocation({ select: (location) => location.state.titlePreview });
  const fallback =
    preview?.id === id && preview.mediaType === mediaType ? previewDetails(preview) : undefined;
  const query = useQuery({
    ...detailsQ(id, mediaType),
    throwOnError: (_, query) => !query.state.data && !fallback,
  });
  const data = query.data ?? fallback;
  if (!data) return <TitleSkeleton />;
  return <TitleContent key={`${mediaType}-${id}`} data={data} />;
}

function TitleContent({ data }: { data: TmdbDetails }) {
  const { mediaType, id } = data;
  const backdrop = data.backdropPath || data.posterPath;
  const bg = backdropUrl(backdrop);
  const poster = posterUrl(data.posterPath, "w500");

  const { openPlayer } = usePlayer();
  const isTv = mediaType === "tv";
  const [season, setSeason] = useState(1);
  const [episode, setEpisode] = useState(1);
  const navigate = useNavigate();
  const { user } = useAuth();
  const episodesQ = useQuery({
    queryKey: ["episodes", id, season],
    queryFn: () => getSeasonEpisodes({ data: { id, season } }),
    enabled: isTv,
  });
  const episodes = episodesQ.data ?? [];

  const [creating, setCreating] = useState(false);
  const handleTheatre = async () => {
    if (creating) return;
    if (!user) {
      toast("Sign in to open a theatre");
      navigate({ to: "/auth", search: { redirect: `/title/${mediaType}/${id}` } });
      return;
    }
    setCreating(true);
    try {
      const code = await createRoom({
        hostId: user.id,
        mediaType,
        tmdbId: id,
        title: data.title,
        ...(isTv ? { season, episode } : {}),
      });
      await navigate({ to: "/theatre/$code", params: { code } });
    } catch {
      toast("Could not open a theatre right now");
    } finally {
      setCreating(false);
    }
  };

  const handlePlay = () =>
    openPlayer(
      isTv
        ? {
            mediaType: "tv",
            id,
            season,
            episode,
            title: data.title,
            posterPath: data.posterPath,
            releaseDate: data.releaseDate,
          }
        : {
            mediaType: "movie",
            id,
            title: data.title,
            posterPath: data.posterPath,
            releaseDate: data.releaseDate,
          },
    );

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <section className="title-backdrop relative h-[clamp(380px,54svh,540px)] w-full overflow-hidden md:h-[clamp(460px,64svh,760px)]">
        {bg && (
          <img
            src={bg}
            srcSet={backdropSrcSet(backdrop)}
            sizes="100vw"
            fetchPriority="high"
            alt={data.title}
            className="h-full w-full object-cover object-top"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-black/20" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/40 to-transparent md:from-black/80" />
        <button
          type="button"
          onClick={() => {
            const idx = window.history.state as { __TSR_index?: number; idx?: number } | null;
            const canBack = (idx?.__TSR_index ?? idx?.idx ?? 0) > 0;
            if (canBack) window.history.back();
            else navigate({ to: "/" });
          }}
          className="pressable absolute left-4 top-20 z-10 inline-flex items-center gap-2 rounded-full glass px-4 py-2 text-sm text-foreground md:left-8 md:top-24"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
      </section>

      <div className="page-width relative z-10 -mt-36 md:-mt-48">
        <div className="flex flex-col gap-8 md:flex-row">
          {poster && (
            <img
              src={poster}
              srcSet={`${posterUrl(data.posterPath, "w342")} 342w, ${poster} 500w`}
              sizes="224px"
              width={500}
              height={750}
              decoding="async"
              loading="lazy"
              alt={data.title}
              className="hidden h-auto w-56 shrink-0 self-start rounded-2xl shadow-card md:block"
            />
          )}

          <div className="min-w-0 flex-1">
            <h1 className="[overflow-wrap:anywhere] text-3xl font-bold text-foreground md:text-5xl">
              {data.title}
            </h1>
            {data.tagline && <p className="mt-2 italic text-muted-foreground">{data.tagline}</p>}

            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              <span className="flex items-center gap-1">
                <Star className="h-4 w-4 fill-primary text-primary" />
                {data.voteAverage.toFixed(1)}
              </span>
              <span>{yearOf(data.releaseDate)}</span>
              {data.runtime ? <span>{data.runtime} min</span> : null}
              <div className="flex flex-wrap gap-2">
                {data.genres.map((g) => (
                  <span
                    key={g.id}
                    className="rounded-full border border-border px-2.5 py-0.5 text-xs"
                  >
                    {g.name}
                  </span>
                ))}
              </div>
            </div>

            {isTv && data.seasons.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-3">
                <Select
                  value={String(season)}
                  onValueChange={(v) => {
                    setSeason(Number(v));
                    setEpisode(1);
                  }}
                >
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Season" />
                  </SelectTrigger>
                  <SelectContent>
                    {data.seasons.map((s) => (
                      <SelectItem key={s.seasonNumber} value={String(s.seasonNumber)}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={String(episode)} onValueChange={(v) => setEpisode(Number(v))}>
                  <SelectTrigger className="w-44">
                    <SelectValue placeholder="Episode" />
                  </SelectTrigger>
                  <SelectContent>
                    {episodes.map((e) => (
                      <SelectItem key={e.episodeNumber} value={String(e.episodeNumber)}>
                        E{e.episodeNumber} · {e.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2 [&>*]:justify-center max-sm:[&>*]:px-2 sm:flex sm:flex-wrap sm:gap-3">
              <button
                data-tv-initial
                data-start-playback
                onClick={handlePlay}
                className="pressable inline-flex items-center gap-2 rounded-full bg-gradient-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-105"
              >
                <Play className="h-4 w-4 fill-current" /> {isTv ? "Play Episode" : "Play"}
              </button>
              <button
                disabled={creating}
                onClick={handleTheatre}
                onPointerEnter={preloadTheatre}
                onTouchStart={preloadTheatre}
                onFocus={preloadTheatre}
                className="pressable inline-flex items-center gap-2 rounded-full glass px-6 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
              >
                <Clapperboard className="h-4 w-4" /> Theatre
              </button>
              <WatchlistButton
                item={{
                  id,
                  mediaType,
                  title: data.title,
                  overview: data.overview,
                  posterPath: data.posterPath,
                  backdropPath: data.backdropPath,
                  releaseDate: data.releaseDate,
                  voteAverage: data.voteAverage,
                  genreIds: data.genres.length
                    ? data.genres.map((genre) => genre.id)
                    : data.genreIds,
                }}
              />
              <Link
                to="/theatre"
                className="inline-flex items-center rounded-full px-3 py-3 text-sm text-zinc-300 underline-offset-4 hover:underline"
              >
                Join with code
              </Link>
            </div>

            <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted-foreground md:text-base">
              {data.overview}
            </p>

            {data.director && (
              <p className="mt-4 text-sm text-muted-foreground">
                <span className="text-foreground">Director:</span> {data.director}
              </p>
            )}
          </div>
        </div>

        <RatingMeter mediaType={mediaType} tmdbId={id} />

        {data.cast.length > 0 && (
          <div className="mt-10">
            <h2 className="mb-4 text-xl font-bold text-foreground">Cast</h2>
            <div className="scrollbar-hide flex gap-4 overflow-x-auto pb-2">
              {data.cast.map((c) => (
                <div key={c.id} className="w-28 shrink-0 text-center">
                  <div className="aspect-square w-28 overflow-hidden rounded-xl bg-muted">
                    {profileUrl(c.profilePath) ? (
                      <img
                        src={profileUrl(c.profilePath)!}
                        alt={c.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="grid h-full place-items-center text-xs text-muted-foreground">
                        N/A
                      </div>
                    )}
                  </div>
                  <p className="mt-2 truncate text-sm font-medium text-foreground">{c.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{c.character}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mt-10">
        {data.similar.length > 0 && <ContentRow title="More Like This" items={data.similar} />}
      </div>

      <Footer />
    </div>
  );
}

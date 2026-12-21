import { useTvMode } from "@/hooks/use-tv-mode";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Info, Play, Star } from "lucide-react";
import type { TmdbItem } from "@/lib/tmdb";
import { backdropSrcSet, backdropUrl, posterUrl, yearOf } from "@/lib/tmdb";
import { useIsPlaying, usePlayer } from "@/components/player/PlayerProvider";
import { WatchlistButton } from "@/components/WatchlistButton";

const genres: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action",
  10765: "Sci-Fi & Fantasy",
  10764: "Reality",
  10762: "Kids",
};

export function HeroCarousel({ items }: { items: TmdbItem[] }) {
  const play = useRef<HTMLButtonElement>(null);
  const slides = items.slice(0, 6);
  const [index, setIndex] = useState(0);
  const [browsing, setBrowsing] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const { openPlayer } = usePlayer();
  const isPlaying = useIsPlaying();
  const { enabled: tv } = useTvMode();
  const reduced = useReducedMotion() || tv;

  useEffect(() => {
    if (slides.length < 2 || isPlaying || browsing || reduced) return;
    const timer = setTimeout(() => setIndex((index + 1) % slides.length), 7000);
    return () => clearTimeout(timer);
  }, [index, slides.length, isPlaying, browsing, reduced]);

  if (!slides.length) return null;

  const current = index % slides.length;
  const active = slides[current];
  const next = slides[(current + 1) % slides.length];
  const currentPath = active.backdropPath || active.posterPath;
  const nextPath = next.backdropPath || next.posterPath;
  const bg = backdropUrl(currentPath);
  const key = `${active.mediaType}-${active.id}`;
  const genre = active.genreIds.map((id) => genres[id]).filter(Boolean)[0];
  const metadata = [
    yearOf(active.releaseDate),
    active.mediaType === "tv" ? "Series" : "Movie",
    genre,
  ].filter(Boolean);

  return (
    <section
      aria-label="Featured titles"
      aria-roledescription="carousel"
      className="tv-hero relative isolate w-full overflow-hidden [touch-action:pan-y_pinch-zoom]"
      onTouchCancel={() => {
        touch.current = null;
      }}
      onFocusCapture={() => setBrowsing(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setBrowsing(false);
      }}
      onTouchStart={({ touches }) => {
        touch.current =
          touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
      }}
      onTouchEnd={({ changedTouches }) => {
        if (!touch.current) return;
        const dx = changedTouches[0].clientX - touch.current.x;
        const dy = changedTouches[0].clientY - touch.current.y;
        touch.current = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          setIndex((current + (dx < 0 ? 1 : -1) + slides.length) % slides.length);
        }
      }}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={key}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.65, ease: "easeInOut" }}
          className="absolute inset-0 -z-20"
        >
          {bg && (
            <img
              src={bg}
              srcSet={backdropSrcSet(currentPath)}
              sizes="100vw"
              alt=""
              decoding="async"
              onLoad={(e) => e.currentTarget.classList.add("loaded")}
              ref={(node) => {
                if (node?.complete) node.classList.add("loaded");
              }}
              fetchPriority={current === 0 ? "high" : "auto"}
              className="hero-backdrop h-full w-full object-cover object-[56%_top] md:object-top"
            />
          )}
          {!tv && next !== active && nextPath && (
            <link
              rel="preload"
              as="image"
              href={backdropUrl(nextPath) ?? undefined}
              imageSrcSet={backdropSrcSet(nextPath)}
              imageSizes="100vw"
              fetchPriority="low"
            />
          )}
        </motion.div>
      </AnimatePresence>

      <div className="hero-shade absolute inset-0 -z-10" />
      <div className="page-width flex min-h-[clamp(490px,69svh,780px)] flex-col justify-end gap-3 pt-24 pb-1 md:min-h-[clamp(530px,70svh,820px)] md:pb-5 lg:flex-row lg:items-end lg:justify-between lg:gap-8 lg:pb-12">
        <div className="min-w-0 text-center md:max-w-xl md:text-left xl:max-w-2xl">
          <div
            key={key}
            className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
          >
            <div className="mb-3 flex items-center justify-center gap-2.5 text-[11px] font-bold tracking-[0.22em] text-primary uppercase md:justify-start md:text-xs">
              <span aria-hidden className="flex -skew-x-[22deg] gap-1">
                <span className="h-3 w-1 bg-primary/40" />
                <span className="h-3 w-1 bg-primary/70" />
                <span className="h-3 w-1 bg-primary" />
              </span>
              PlayHub Spotlight
            </div>
            <h2
              className={`font-bold leading-[1.04] tracking-[-0.045em] text-balance [overflow-wrap:anywhere] ${active.title.length > 26 ? "text-3xl md:text-5xl xl:text-6xl" : "text-[clamp(2.25rem,6vw,5.5rem)]"}`}
            >
              {active.title}
            </h2>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm font-medium text-zinc-200 md:justify-start">
              {active.voteAverage > 0 && (
                <span className="flex items-center gap-1.5 font-bold text-white">
                  <Star className="size-4 fill-primary text-primary" />
                  {active.voteAverage.toFixed(1)}
                </span>
              )}
              {metadata.map((value) => (
                <span
                  key={value}
                  className="flex items-center gap-3 not-first:before:size-1 not-first:before:rounded-full not-first:before:bg-white/45"
                >
                  {value}
                </span>
              ))}
            </div>
            <p className="mx-auto mt-3 line-clamp-2 max-w-lg md:mx-0 text-sm leading-relaxed text-zinc-200 md:mt-4 md:line-clamp-3 md:text-base">
              {active.overview}
            </p>
          </div>
          <div className="hero-actions mt-5 flex items-center justify-center gap-2 md:mt-7 md:justify-start md:gap-3">
            <button
              type="button"
              ref={play}
              data-tv-initial
              data-start-playback
              onClick={() =>
                openPlayer({
                  releaseDate: active.releaseDate,
                  mediaType: active.mediaType,
                  id: active.id,
                  title: active.title,
                  posterPath: active.posterPath,
                })
              }
              className="pressable inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-black transition-colors hover:bg-white sm:h-12 sm:px-7 sm:text-base"
            >
              <Play className="size-4 fill-current sm:size-5" /> Watch Now
            </button>
            <Link
              to="/title/$mediaType/$id"
              state={{ titlePreview: active }}
              params={{ mediaType: active.mediaType, id: String(active.id) }}
              className="pressable glass inline-flex h-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors hover:bg-white/20 sm:h-12 sm:px-6 sm:text-base"
            >
              <Info className="size-4 sm:size-5" /> More Info
            </Link>
            <WatchlistButton key={key} item={active} compact />
          </div>
        </div>

        {slides.length > 1 && (
          <div className="flex shrink-0 items-center justify-center gap-0.5 md:justify-start lg:gap-2.5">
            {slides.map((s, i) => {
              const poster = posterUrl(s.posterPath || s.backdropPath, "w185");
              return (
                <button
                  key={`${s.mediaType}-${s.id}`}
                  type="button"
                  onFocus={() => {
                    if (tv) setIndex(i);
                  }}
                  onClick={() => {
                    setIndex(i);
                    if (tv) play.current?.focus({ preventScroll: true });
                  }}
                  aria-label={`Show ${s.title}`}
                  aria-pressed={i === current}
                  className="group grid h-10 min-w-7 place-items-center rounded-lg lg:h-auto lg:w-[clamp(3rem,4.7vw,4.75rem)]"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-white/45 transition-all group-aria-pressed:w-6 group-aria-pressed:bg-primary lg:hidden" />
                  <span className="hidden aspect-[2/3] w-full overflow-hidden rounded-lg bg-card opacity-65 ring-1 ring-white/20 transition-all group-hover:opacity-100 group-aria-pressed:opacity-100 group-aria-pressed:ring-2 group-aria-pressed:ring-primary motion-safe:group-aria-pressed:-translate-y-2 lg:block">
                    {poster && (
                      <img
                        src={poster}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="size-full object-cover"
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

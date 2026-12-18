import { Link } from "@tanstack/react-router";
import { Star, Play } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import type { TmdbItem } from "@/lib/tmdb";
import { posterUrl, yearOf } from "@/lib/tmdb";
import { usePlayer } from "@/components/player/PlayerProvider";
import { getProgress, subscribe } from "@/lib/watch-progress";
import { RatingMeter } from "@/components/RatingMeter";

export function MovieCard({
  item,
  priority = false,
  upcoming = false,
}: {
  item: TmdbItem;
  priority?: boolean;
  upcoming?: boolean;
}) {
  const poster = posterUrl(item.posterPath, "w342");
  const { openPlayer } = usePlayer();
  const progress = useSyncExternalStore(
    subscribe,
    () => getProgress(item.id, item.mediaType),
    () => 0,
  );
  const [hovered, setHovered] = useState(false);

  return (
    <div
      className="group relative w-[150px] max-w-full shrink-0 md:w-[180px]"
      onMouseEnter={() => {
        if (!upcoming && window.matchMedia("(hover: hover)").matches) setHovered(true);
      }}
      onMouseLeave={() => setHovered(false)}
    >
      <Link
        to="/title/$mediaType/$id"
        state={{ titlePreview: item }}
        params={{ mediaType: item.mediaType, id: String(item.id) }}
        className="block rounded-xl"
      >
        <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-muted ring-1 ring-inset ring-white/10">
          {poster ? (
            <img
              src={poster}
              alt=""
              srcSet={`${posterUrl(item.posterPath, "w185")} 185w, ${poster} 342w`}
              sizes="(min-width: 768px) 180px, 150px"
              width={342}
              height={513}
              loading={priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : "auto"}
              decoding="async"
              className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
            />
          ) : (
            <div className="grid h-full place-items-center px-2 text-center text-sm text-muted-foreground">
              {item.title}
            </div>
          )}
          {!upcoming && hovered && (
            <div className="absolute inset-x-0 bottom-0 hidden h-20 items-end bg-gradient-to-t from-black/95 to-transparent p-3 [@media(hover:hover)]:flex">
              <RatingMeter mediaType={item.mediaType} tmdbId={item.id} compact />
            </div>
          )}
          {progress > 0 && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
              <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>
        <h3
          className="mt-2 truncate text-sm font-bold transition-colors group-hover:text-primary"
          title={item.title}
        >
          {item.title}
        </h3>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>{item.mediaType === "tv" ? "Series" : "Movie"}</span>
          {item.releaseDate && (
            <span>
              ·{" "}
              {upcoming
                ? new Date(item.releaseDate).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    timeZone: "UTC",
                  })
                : yearOf(item.releaseDate)}
            </span>
          )}
          {!upcoming && item.voteAverage > 0 && (
            <span className="ml-auto flex items-center gap-1 text-zinc-200">
              <Star className="size-3 fill-primary text-primary" />
              {item.voteAverage.toFixed(1)}
            </span>
          )}
        </div>
      </Link>
      {!upcoming && (
        <button
          type="button"
          aria-label={`Play ${item.title}`}
          data-start-playback
          onClick={() =>
            openPlayer({
              mediaType: item.mediaType,
              id: item.id,
              title: item.title,
              posterPath: item.posterPath,
            })
          }
          className="absolute right-2 bottom-[3.6rem] grid size-10 place-items-center rounded-full border border-white/30 bg-black/65 text-white transition-opacity hover:bg-primary hover:text-black [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
        >
          <Play className="ml-0.5 size-4 fill-current" />
        </button>
      )}
    </div>
  );
}

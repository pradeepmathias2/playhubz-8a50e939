import { RowHeading } from "./RowHeading";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Play, X } from "lucide-react";
import { motion } from "framer-motion";
import { posterUrl } from "@/lib/tmdb";
import { usePlayer } from "@/components/player/PlayerProvider";
import {
  clearProgress,
  getContinueWatching,
  subscribe,
  type WatchEntry,
} from "@/lib/watch-progress";

export function ContinueWatchingRow() {
  const ref = useRef<HTMLDivElement>(null);
  const { openPlayer } = usePlayer();
  const [entries, setEntries] = useState<WatchEntry[]>([]);

  useEffect(() => {
    const update = () => setEntries(getContinueWatching());
    update();
    return subscribe(update);
  }, []);

  if (!entries.length) return null;

  return (
    <section className="py-3">
      <RowHeading title="Continue Watching" row={ref} count={entries.length} />
      <div ref={ref} className="catalog-track">
        {entries.map((entry) => {
          const poster = posterUrl(entry.posterPath, "w342");
          return (
            <motion.div
              key={`${entry.mediaType}-${entry.id}`}
              whileHover={{ scale: 1.02, y: -3 }}
              transition={{ type: "spring", stiffness: 300, damping: 22 }}
            >
              <div className="group relative block w-[150px] shrink-0 overflow-hidden rounded-xl bg-card shadow-card md:w-[180px]">
                <Link
                  to="/title/$mediaType/$id"
                  params={{ mediaType: entry.mediaType, id: String(entry.id) }}
                  className="block"
                >
                  <div className="aspect-[2/3] w-full overflow-hidden bg-muted">
                    {poster ? (
                      <img
                        src={poster}
                        srcSet={`${posterUrl(entry.posterPath, "w185")} 185w, ${poster} 342w`}
                        sizes="(min-width: 768px) 180px, 150px"
                        decoding="async"
                        alt={entry.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                      />
                    ) : (
                      <div className="grid h-full place-items-center text-xs text-muted-foreground">
                        No image
                      </div>
                    )}
                  </div>
                </Link>

                <button
                  type="button"
                  aria-label={`Remove ${entry.title}`}
                  onClick={() => clearProgress(entry.id, entry.mediaType)}
                  className="absolute right-2 top-2 z-10 grid size-9 place-items-center rounded-full bg-black/60 text-white transition-opacity [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  aria-label={`Resume ${entry.title}`}
                  data-start-playback
                  onClick={() =>
                    openPlayer({
                      mediaType: entry.mediaType,
                      id: entry.id,
                      title: entry.title,
                      posterPath: entry.posterPath,
                      season: entry.season,
                      episode: entry.episode,
                    })
                  }
                  className="absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-gradient-primary shadow-glow transition-transform hover:scale-110"
                >
                  <Play className="h-5 w-5 fill-primary-foreground text-primary-foreground" />
                </button>

                <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50">
                  <div
                    className="h-full bg-gradient-primary"
                    style={{ width: `${entry.progress}%` }}
                  />
                </div>
              </div>
              <p className="mt-2 max-w-[150px] line-clamp-1 px-1 text-sm md:max-w-[180px] font-medium text-foreground">
                {entry.title}
                {entry.mediaType === "tv" && entry.season
                  ? ` · S${entry.season}E${entry.episode}`
                  : ""}
              </p>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

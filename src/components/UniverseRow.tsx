import { useTvMode } from "@/hooks/use-tv-mode";
import { RowHeading } from "./RowHeading";
import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { UNIVERSES, universeCount } from "@/lib/universes";
import { backdropUrl } from "@/lib/tmdb";

export function UniverseRow() {
  const { enabled: tv } = useTvMode();
  const ref = useRef<HTMLDivElement>(null);
  return (
    <section className="py-3">
      <RowHeading title="Cinematic Universes" row={ref} count={UNIVERSES.length} />
      <div ref={ref} className="catalog-track">
        {UNIVERSES.map((u) => (
          <Link
            preload={tv ? false : "intent"}
            key={u.slug}
            to="/universe/$slug"
            params={{ slug: u.slug }}
            className="group relative block aspect-video w-[260px] shrink-0 overflow-hidden rounded-xl bg-muted ring-1 ring-border transition-all duration-300 hover:-translate-y-1 hover:ring-primary hover:shadow-[0_10px_30px_-10px_var(--primary)] md:w-[340px]"
          >
            <img
              src={backdropUrl(u.bannerPath, "w780") ?? undefined}
              alt=""
              loading="lazy"
              fetchPriority="low"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-3 md:p-4">
              <p className="text-base font-black uppercase tracking-wide text-foreground md:text-lg">
                {u.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {universeCount(u)} titles · watch order
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

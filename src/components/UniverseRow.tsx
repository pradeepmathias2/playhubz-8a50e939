import { useTvMode } from "@/hooks/use-tv-mode";
import { RowHeading } from "./RowHeading";
import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { UNIVERSES, universeCount } from "@/lib/universes";
import { ArrowUpRight } from "lucide-react";

const art: Record<string, string> = {
  "fast-and-furious": "png",
  conjuring: "jpg",
};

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
            className="universe-tile group block w-[238px] shrink-0 rounded-2xl md:w-[308px]"
            data-brand={u.slug}
            aria-label={u.name + " · " + universeCount(u) + " titles · Watch order"}
          >
            <div className="universe-art">
              <img
                src={"/universes/" + u.slug + "." + (art[u.slug] ?? "svg")}
                alt={u.name}
                loading="lazy"
                decoding="async"
                fetchPriority="low"
              />
            </div>
            <div className="flex items-center justify-between gap-2 px-2 pt-3 text-xs font-medium text-zinc-400 md:text-sm">
              <span>{universeCount(u)} titles</span>
              <span className="flex items-center gap-1 text-zinc-200 group-hover:text-primary group-focus:text-primary">
                Watch order <ArrowUpRight size={15} />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

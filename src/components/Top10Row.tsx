import { useTvMode } from "@/hooks/use-tv-mode";
import { RowHeading } from "./RowHeading";
import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import type { TmdbItem } from "@/lib/tmdb";
import { posterUrl } from "@/lib/tmdb";

export function Top10Row({ items }: { items: TmdbItem[] }) {
  const { enabled: tv } = useTvMode();
  const ref = useRef<HTMLOListElement>(null);
  if (!items?.length) return null;
  return (
    <section className="py-3">
      <RowHeading
        title="Top 10 This Week"
        row={ref}
        count={items.length}
        firstItem={`${items[0].mediaType}-${items[0].id}`}
      />
      <ol ref={ref} className="catalog-track">
        {items.map((item, i) => (
          <li key={item.id} className="flex shrink-0 items-center gap-1.5 md:gap-2">
            <span
              aria-hidden
              className="shrink-0 select-none font-display text-[84px] font-bold leading-none text-transparent tabular-nums md:text-[124px]"
              style={{
                WebkitTextStroke: "2px color-mix(in oklch, var(--primary) 80%, transparent)",
              }}
            >
              {i + 1}
            </span>
            <Link
              preload={tv ? false : "intent"}
              to="/title/$mediaType/$id"
              state={{ titlePreview: item }}
              params={{ mediaType: item.mediaType, id: String(item.id) }}
              className="group relative block w-[120px] overflow-hidden rounded-xl bg-muted shadow-lg ring-1 ring-border hover:ring-primary/60 md:w-[160px]"
            >
              <img
                src={posterUrl(item.posterPath, "w342") ?? undefined}
                srcSet={
                  item.posterPath
                    ? `${posterUrl(item.posterPath, "w185")} 185w, ${posterUrl(item.posterPath, "w342")} 342w`
                    : undefined
                }
                sizes="(min-width: 768px) 160px, 120px"
                width={342}
                height={513}
                alt={`#${i + 1} ${item.title}`}
                loading={i < 5 ? "eager" : "lazy"}
                decoding="async"
                className="aspect-[2/3] w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
              />
              <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-full glass px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                <Star className="h-3 w-3 fill-primary text-primary" />
                {item.voteAverage.toFixed(1)}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

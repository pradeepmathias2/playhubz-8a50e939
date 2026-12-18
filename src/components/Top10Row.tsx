import { RowHeading } from "./RowHeading";
import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import type { TmdbItem } from "@/lib/tmdb";
import { posterUrl } from "@/lib/tmdb";

export function Top10Row({ items }: { items: TmdbItem[] }) {
  const ref = useRef<HTMLOListElement>(null);
  if (!items?.length) return null;
  return (
    <section className="py-3">
      <RowHeading title="Top 10 This Week" row={ref} count={items.length} />
      <ol ref={ref} className="catalog-track">
        {items.map((item, i) => (
          <li key={item.id} className="flex shrink-0 items-center">
            <span
              aria-hidden
              className="-mr-4 select-none text-[96px] font-black leading-none tracking-[-0.06em] text-transparent md:-mr-6 md:text-[150px]"
              style={{
                WebkitTextStroke: "2px color-mix(in oklch, var(--primary) 80%, transparent)",
              }}
            >
              {i + 1}
            </span>
            <Link
              to="/title/$mediaType/$id"
              state={{ titlePreview: item }}
              params={{ mediaType: item.mediaType, id: String(item.id) }}
              preload="intent"
              className="relative z-10 block w-[120px] overflow-hidden rounded-xl bg-muted shadow-lg ring-1 ring-border transition-transform duration-200 hover:scale-105 md:w-[160px]"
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
                className="aspect-[2/3] w-full object-cover"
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

import { RowHeading } from "./RowHeading";
import { useRef } from "react";
import type { TmdbItem } from "@/lib/tmdb";
import { MovieCard } from "./MovieCard";

export function ContentRow({
  title,
  items,
  priority = false,
}: {
  title: string;
  items: TmdbItem[];
  priority?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  if (!items?.length) return null;

  return (
    <section className="py-3 [content-visibility:auto] [contain-intrinsic-size:auto_340px]">
      <RowHeading
        title={title}
        row={ref}
        count={items.length}
        firstItem={`${items[0].mediaType}-${items[0].id}`}
      />
      <div ref={ref} className="catalog-track">
        {items.map((item, index) => (
          <MovieCard
            key={`${item.mediaType}-${item.id}`}
            item={item}
            priority={priority && index < 4}
          />
        ))}
      </div>
    </section>
  );
}

export function ContentRowSkeleton({ title }: { title: string }) {
  return (
    <section className="py-4">
      <h2 className="page-width mb-3 text-xl font-bold md:text-2xl">{title}</h2>
      <div className="page-width flex gap-3 overflow-hidden">
        {Array.from({ length: 7 }).map((_, i) => (
          <div
            key={i}
            className="aspect-[2/3] w-[150px] shrink-0 animate-pulse rounded-xl bg-muted md:w-[180px]"
          />
        ))}
      </div>
    </section>
  );
}

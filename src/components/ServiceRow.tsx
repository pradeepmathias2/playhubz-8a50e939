import { Link } from "@tanstack/react-router";
import { useRef, type CSSProperties } from "react";
import { services, marketFor } from "@/lib/services";
import { useTvMode } from "@/hooks/use-tv-mode";
import { RowHeading } from "./RowHeading";

export function ServiceRow() {
  const ref = useRef<HTMLDivElement>(null);
  const { enabled: tv } = useTvMode();
  return (
    <section className="py-3">
      <RowHeading title="Browse by platform" row={ref} count={services.length} />
      <div className="catalog-track services" ref={ref}>
        {services.map((s) => (
          <Link
            key={s.slug}
            to="/streaming/$slug"
            params={{ slug: s.slug }}
            search={{ region: marketFor(s) }}
            preload={tv ? false : "intent"}
            preloadDelay={100}
            style={{ "--tint": s.color } as CSSProperties}
            className="service-tile"
            aria-label={s.name}
          >
            <img
              className={"service-logo " + s.slug}
              src={"/services/" + s.art}
              alt={s.name}
              loading="lazy"
              decoding="async"
            />
          </Link>
        ))}
      </div>
    </section>
  );
}

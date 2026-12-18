import { useEffect, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function RowHeading({
  title,
  row,
  count,
}: {
  title: string;
  row: RefObject<HTMLElement | null>;
  count: number;
}) {
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);
  useEffect(() => {
    const track = row.current;
    if (!track) return;
    const update = () => {
      setAtStart(track.scrollLeft <= 1);
      setAtEnd(track.scrollLeft + track.clientWidth >= track.scrollWidth - 1);
    };
    const observer = new ResizeObserver(update);
    observer.observe(track);
    track.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", update);
    };
  }, [row, count]);

  const scroll = (direction: number) => {
    const track = row.current;
    if (!track) return;
    track.scrollBy({
      left: direction * track.clientWidth * 0.8,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };

  return (
    <div className="page-width mb-1 flex items-center justify-between gap-2 md:mb-2 md:min-h-10">
      <h2 className="text-xl font-bold tracking-tight md:text-2xl">{title}</h2>
      {!(atStart && atEnd) && (
        <div className="hidden gap-2 md:flex">
          <button
            className="row-arrow"
            type="button"
            disabled={atStart}
            aria-label={`Previous in ${title}`}
            onClick={() => scroll(-1)}
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            className="row-arrow"
            type="button"
            disabled={atEnd}
            aria-label={`Next in ${title}`}
            onClick={() => scroll(1)}
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
}

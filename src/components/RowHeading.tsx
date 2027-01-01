import { useTvMode } from "@/hooks/use-tv-mode";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function RowHeading({
  title,
  row,
  count,
  firstItem,
}: {
  title: string;
  row: RefObject<HTMLElement | null>;
  count: number;
  firstItem?: string;
}) {
  const { enabled: tv } = useTvMode();
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);
  const leader = useRef(firstItem);
  // New tracks start at zero; measuring them on mount forces offscreen layout.
  // Reset only when an existing track changes its first title.
  useLayoutEffect(() => {
    const changed = leader.current !== firstItem;
    leader.current = firstItem;
    if (tv || !changed) return; // The remote restores the focused card, including its horizontal position.
    const reset = () => {
      const track = row.current;
      // Avoid a no-op scroll and its layout/scroll notifications on every row.
      if (track && Math.abs(track.scrollLeft) > 1) {
        track.scrollTo({ left: 0, behavior: "instant" });
      }
    };
    reset();
    // Layout may also restore a stale horizontal offset after route navigation.
    const frame = requestAnimationFrame(reset);
    return () => cancelAnimationFrame(frame);
  }, [row, firstItem, tv]);

  useEffect(() => {
    if (tv) return;
    const track = row.current;
    if (!track) return;
    const desktop = window.matchMedia("(min-width: 768px)");
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!desktop.matches) return;
      setAtStart(track.scrollLeft <= 1);
      setAtEnd(track.scrollLeft + track.clientWidth >= track.scrollWidth - 1);
    };
    const schedule = () => {
      if (desktop.matches && !frame) frame = requestAnimationFrame(update);
    };
    // Mobile arrows are hidden: do not measure every offscreen shelf for them.
    const observer = new ResizeObserver(schedule);
    const monitor = () => {
      observer.disconnect();
      if (desktop.matches) {
        observer.observe(track);
        schedule();
      }
    };
    monitor();
    desktop.addEventListener("change", monitor);
    track.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      desktop.removeEventListener("change", monitor);
      track.removeEventListener("scroll", schedule);
    };
  }, [row, count, tv]);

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
      {!tv && !(atStart && atEnd) && (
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

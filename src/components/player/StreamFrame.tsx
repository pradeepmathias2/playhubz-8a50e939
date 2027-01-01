import { Check, Server } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { inCredits, initialPlayback, playbackUpdate } from "@/lib/episode-playback";
import {
  permissions,
  reportsFailure,
  sandboxFor,
  servers,
  playerUrl,
  isVidBoltEmbed,
  type PlayerTarget,
  type EmbedSource,
} from "@/lib/embed";
import { resumePosition, savePosition } from "@/lib/watch-progress";

export function StreamFrame({
  source,
  target,
  userId,
  title,
  className,
  onLoad,
  onError,
  onStatus,
}: {
  source: EmbedSource;
  target?: PlayerTarget;
  userId?: string;
  title: string;
  className: string;
  onLoad?: () => void;
  onError?: () => void;
  onStatus?: (credits: boolean) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const bolt = isVidBoltEmbed(source);
  // Fixed for the lifetime of this iframe. Persisting progress must never
  // cause a navigation. Shared theatre screenings don't use personal bookmarks.
  const [startAt] = useState(() => (bolt && target ? resumePosition(target, userId) : 0));
  useEffect(() => {
    let clock = initialPlayback;
    let dirty = false;
    let lastSave = 0;
    let restoring = startAt > 0;
    let sought = false;
    let credits: boolean | undefined;
    const origin = new URL(source.url).origin;
    const flush = () => {
      if (!dirty || !target) return;
      savePosition(target, clock, userId);
      lastSave = Date.now();
      dirty = false;
    };
    const background = () => {
      flush();
      if (bolt && target) frame.current?.contentWindow?.postMessage({ type: "pause" }, origin);
    };
    const visibility = () => {
      if (document.hidden) flush();
    };
    const message = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== origin)
        return;
      if (reportsFailure(event.data)) return onError?.();
      const result = playbackUpdate(clock, event.data);
      if (!result) return;
      clock = result;
      if (bolt && target) {
        // A fresh player can report 0 before it applies startAt. Don't lose
        // the old position if the viewer backs out during buffering.
        if (
          restoring &&
          (clock.ended ||
            clock.time >= Math.max(1, startAt - 3) ||
            (clock.duration > 0 && startAt >= clock.duration))
        )
          restoring = false;
        if (restoring && clock.time > 0 && !sought) {
          sought = true;
          frame.current.contentWindow?.postMessage({ type: "seek", time: startAt }, origin);
        }
        if (!restoring && (clock.ended || clock.time > 0)) {
          dirty = true;
          if (clock.ended || event.data?.type === "pause" || Date.now() - lastSave >= 3000) flush();
        }
      }
      const nearEnd = inCredits(result);
      if (credits !== nearEnd) onStatus?.(nearEnd);
      credits = nearEnd;
    };
    window.addEventListener("message", message);
    window.addEventListener("pagehide", flush);
    window.addEventListener("playhub:background", background);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("message", message);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("playhub:background", background);
      document.removeEventListener("visibilitychange", visibility);
      flush();
    };
  }, [source.url, bolt, startAt, target, userId, onError, onStatus]);
  return (
    <iframe
      ref={frame}
      key={source.url}
      id="player-iframe"
      title={title + " · " + source.name}
      src={playerUrl(source, startAt)}
      sandbox={sandboxFor(source)}
      allow={permissions}
      allowFullScreen
      scrolling="no"
      referrerPolicy="origin"
      onLoad={onLoad}
      onError={onError}
      className={className}
    />
  );
}

export function ServerChoices({
  sources,
  active,
  select,
}: {
  sources: EmbedSource[];
  active?: number;
  select: (key: number) => void;
}) {
  return (
    <div className="space-y-3">
      {[false, true].map((anime) => {
        const group = sources.filter((s) => !!s.anime === anime);
        return group.length ? (
          <div key={String(anime)}>
            {anime && <h3 className="mb-2 font-semibold">Anime</h3>}
            <div className="grid grid-cols-2 gap-2">
              {group.map((s) => (
                <button
                  type="button"
                  key={s.key}
                  aria-label={s.name}
                  aria-pressed={active === s.key}
                  onClick={() => select(s.key)}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[.04] px-2.5 py-2 text-left text-sm font-medium hover:bg-white/10 aria-pressed:border-primary/60 aria-pressed:bg-primary/10 aria-pressed:text-primary"
                >
                  {active === s.key ? (
                    <Check className="size-4 shrink-0" />
                  ) : (
                    <Server className="size-4 shrink-0 opacity-50" />
                  )}
                  <span className="min-w-0">
                    {s.name}
                    {s.key === servers.loki && (
                      <span className="block text-xs font-normal text-primary">
                        Pop-ups blocked
                      </span>
                    )}
                    {(s.key === servers.nxsha || s.key === servers.anime) && (
                      <span className="block text-xs font-normal text-amber-300">May show ads</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null;
      })}
    </div>
  );
}

import { Check, Server } from "lucide-react";
import { permissions, sandbox, type EmbedSource } from "@/lib/embed";

export function StreamFrame({
  source,
  title,
  className,
  onLoad,
  onError,
}: {
  source: EmbedSource;
  title: string;
  className: string;
  onLoad?: () => void;
  onError?: () => void;
}) {
  return (
    <iframe
      key={source.url}
      id="player-iframe"
      title={title + " · " + source.name}
      src={source.url}
      sandbox={sandbox}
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
                  aria-pressed={active === s.key}
                  onClick={() => select(s.key)}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[.04] px-2.5 py-2 text-left text-sm font-medium hover:bg-white/10 aria-pressed:border-primary/60 aria-pressed:bg-primary/10 aria-pressed:text-primary"
                >
                  {active === s.key ? (
                    <Check className="size-4 shrink-0" />
                  ) : (
                    <Server className="size-4 shrink-0 opacity-50" />
                  )}
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        ) : null;
      })}
    </div>
  );
}

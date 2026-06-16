import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, RefreshCw, ExternalLink } from "lucide-react";
import { buildEmbedUrls, type PlayerTarget } from "@/lib/embed";
import { elapsedToProgress, upsertProgress } from "@/lib/watch-progress";

interface PlayerContextValue {
  openPlayer: (target: PlayerTarget) => void;
  closePlayer: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used within a PlayerProvider");
  return ctx;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<PlayerTarget | null>(null);

  const openPlayer = useCallback((t: PlayerTarget) => setTarget(t), []);
  const closePlayer = useCallback(() => setTarget(null), []);

  const value = useMemo(() => ({ openPlayer, closePlayer }), [openPlayer, closePlayer]);

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <PlayerModal target={target} onClose={closePlayer} />
    </PlayerContext.Provider>
  );
}

function PlayerModal({ target, onClose }: { target: PlayerTarget | null; onClose: () => void }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [providerIndex, setProviderIndex] = useState(0);
  const [loading, setLoading] = useState(true);

  // Vidlink refuses to play when an ANCESTOR frame is sandboxed (e.g. the
  // Lovable editor preview). Detect when we're running inside another frame so
  // we can offer a direct "open in new tab" fallback instead of the provider's
  // "Please Disable Sandbox" screen. On the real/published site we're top-level
  // and the inline player works normally.
  const isFramed = typeof window !== "undefined" && window.self !== window.top;

  const urls = useMemo(() => (target ? buildEmbedUrls(target) : []), [target]);
  const currentUrl = urls[providerIndex] ?? "";

  // Reset state whenever a new title is opened.
  useEffect(() => {
    if (target) {
      setProviderIndex(0);
      setLoading(true);
    }
  }, [target]);

  // Escape key closes the player.
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // Safety-net: cross-origin iframes rarely fire onError. If nothing loads in
  // time, advance to the next provider automatically.
  useEffect(() => {
    if (!target) return;
    setLoading(true);
    const timer = setTimeout(() => {
      setProviderIndex((i) => (i + 1 < urls.length ? i + 1 : i));
    }, 12000);
    return () => clearTimeout(timer);
  }, [target, providerIndex, urls.length]);

  // Approximate "Continue Watching" progress from elapsed time while open.
  useEffect(() => {
    if (!target) return;
    const startedAt = Date.now();

    const save = () => {
      const elapsedSec = (Date.now() - startedAt) / 1000;
      upsertProgress({
        id: target.id,
        mediaType: target.mediaType,
        title: target.title ?? "Untitled",
        posterPath: target.posterPath ?? null,
        season: target.season,
        episode: target.episode,
        progress: elapsedToProgress(elapsedSec),
      });
    };

    // Record immediately so it shows up even on a quick close.
    save();
    const interval = setInterval(save, 15000);
    return () => {
      clearInterval(interval);
      save();
    };
  }, [target]);

  function handleClose() {
    // Stop playback completely by clearing the src before unmounting.
    if (iframeRef.current) iframeRef.current.src = "";
    onClose();
  }

  function reloadSource() {
    setProviderIndex((i) => (i + 1) % Math.max(urls.length, 1));
    setLoading(true);
  }

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="fixed inset-0 z-[9999] flex h-screen w-screen items-center justify-center bg-black/95"
          role="dialog"
          aria-modal="true"
        >
          <button
            onClick={handleClose}
            aria-label="Close player"
            className="absolute right-[30px] top-[20px] z-[10000] text-[2rem] leading-none text-white transition-opacity hover:opacity-70"
          >
            <X className="h-8 w-8" />
          </button>

          <div className="absolute left-[30px] top-[24px] z-[10000] flex items-center gap-2">
            <button
              onClick={reloadSource}
              className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
            >
              <RefreshCw className="h-4 w-4" /> Reload
            </button>
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
            >
              <ExternalLink className="h-4 w-4" /> Open in new tab
            </a>
          </div>

          {isFramed ? (
            // Running inside a sandboxed preview frame — Vidlink would show
            // "Please Disable Sandbox". Offer a direct, top-level player link.
            <div className="flex w-[90vw] max-w-md flex-col items-center gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-8 text-center text-white">
              <p className="text-sm text-white/80">
                The player can't run inside this preview frame. Open it in a new
                tab to watch.
              </p>
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90"
              >
                <ExternalLink className="h-4 w-4" /> Open player
              </a>
            </div>
          ) : (
            <>
              {loading && (
                <div className="absolute inset-0 z-[9999] flex flex-col items-center justify-center gap-5 bg-black">
                  <div className="relative h-16 w-16">
                    <div className="absolute inset-0 animate-ping rounded-full bg-primary/30" />
                    <div className="absolute inset-2 animate-spin rounded-full border-2 border-transparent border-t-primary border-r-primary" />
                    <div className="absolute inset-0 flex items-center justify-center text-lg font-bold text-primary">
                      ▶
                    </div>
                  </div>
                  <span className="text-sm font-medium tracking-wide text-white/80">
                    Loading your stream…
                  </span>
                </div>
              )}

              <iframe
                ref={iframeRef}
                id="player-iframe"
                key={currentUrl}
                src={currentUrl}
                title="PlayHub Player"
                allowFullScreen
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                referrerPolicy="origin"
                sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
                onLoad={() => setLoading(false)}
                onError={reloadSource}
                className="h-[50vh] w-screen rounded-lg border-0 bg-black md:h-[80vh] md:w-[90vw]"
              />
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

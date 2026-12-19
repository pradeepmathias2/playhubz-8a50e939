import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { X, RefreshCw, ExternalLink, Server } from "lucide-react";
import { MUSIC_OFF_KEY, MusicSettings, useMusicSettings } from "./MusicSettings";
import backgroundTrack from "@/assets/end-of-the-world.mp3";
import { buildEmbedUrls, isMobileDevice, type PlayerTarget } from "@/lib/embed";
import { elapsedToProgress, upsertProgress } from "@/lib/watch-progress";
import { markWatched, setPlayerOpen } from "@/lib/activity";

interface PlayerContextValue {
  openPlayer: (target: PlayerTarget) => void;
  closePlayer: () => void;
  setTheatrePlaying: (playing: boolean) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

// Only the carousel needs to re-render on playback changes, not every poster.
const PlayingContext = createContext(false);

export function useIsPlaying() {
  return useContext(PlayingContext);
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used within a PlayerProvider");
  return ctx;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<PlayerTarget | null>(null);
  const [theatrePlaying, setTheatrePlaying] = useState(false);
  const isPlaying = !!target || theatrePlaying;
  const openPlayer = useCallback((t: PlayerTarget) => setTarget(t), []);
  const closePlayer = useCallback(() => setTarget(null), []);
  const value = useMemo(
    () => ({ openPlayer, closePlayer, setTheatrePlaying }),
    [openPlayer, closePlayer],
  );

  return (
    <PlayerContext.Provider value={value}>
      <MusicSettings>
        <BackgroundMusic paused={isPlaying} />
        <PlayingContext.Provider value={isPlaying}>{children}</PlayingContext.Provider>
      </MusicSettings>
      <PlayerModal target={target} onClose={closePlayer} />
    </PlayerContext.Provider>
  );
}

const musicVolume = 0.2;

// Start from the streamed HTML before the app bundle hydrates. Native autoplay
// alone would start at full volume. React owns all subsequent pause/resume events.
const startMusic = `{
  const audio = document.currentScript?.previousElementSibling;
  if (audio instanceof HTMLAudioElement) {
    audio.volume = ${musicVolume};
    let off = false;
    try { off = !!localStorage.getItem("${MUSIC_OFF_KEY}"); } catch {}
    if (!off) audio.play().catch(() => {});
  }
}`;

function BackgroundMusic({ paused }: { paused: boolean }) {
  const { enabled } = useMusicSettings();
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const music = ref.current;
    if (!music) return;
    if (paused || !enabled) {
      music.pause();
      return;
    }
    music.volume = musicVolume;
    const gestures = new AbortController();
    const play = async (event?: Event) => {
      // A first tap on Play should go straight to the movie without a burst of music.
      if (event?.target instanceof Element && event.target.closest("[data-start-playback]")) return;
      if (!music.paused) return;
      try {
        await music.play();
        gestures.abort();
      } catch (error) {
        // Some browsers require a user gesture before allowing sound.
        if (!(error instanceof DOMException && error.name === "NotAllowedError")) return;
        for (const event of ["click", "keydown", "touchend", "pointerup"]) {
          window.addEventListener(event, play, {
            signal: gestures.signal,
            capture: true,
            passive: true,
          });
        }
      }
    };
    void play();
    return () => {
      gestures.abort();
      // Keep the same source and playhead across movie and theatre sessions.
      music.pause();
    };
  }, [paused, enabled]);
  return (
    <>
      <audio ref={ref} src={backgroundTrack} preload="metadata" loop />
      <script dangerouslySetInnerHTML={{ __html: startMusic }} />
    </>
  );
}

// Remove the stream as soon as the modal starts fading out. Navigating it
// to an empty URL would add an extra Back step to the browser history.
function PlayerFrame(props: ComponentProps<"iframe">) {
  const present = useIsPresent();
  return present ? <iframe {...props} /> : null;
}

function PlayerModal({ target, onClose }: { target: PlayerTarget | null; onClose: () => void }) {
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [exhausted, setExhausted] = useState(false);

  // Third-party players may be blocked inside the Lovable editor frame. Detect
  // that case so users can open the requested provider in a normal tab.
  const isFramed = typeof window !== "undefined" && window.self !== window.top;

  const [mobile, setMobile] = useState(false);
  useEffect(() => setMobile(isMobileDevice()), []);

  const [sourceIndex, setSourceIndex] = useState(0);
  const urls = useMemo(() => (target ? buildEmbedUrls(target) : []), [target]);
  const currentUrl = urls[sourceIndex] ?? urls[0] ?? "";
  const onBackup = sourceIndex > 0;

  // Reset state whenever a new title is opened.
  useEffect(() => {
    if (target) {
      setLoading(true);
      setExhausted(false);
      setSourceIndex(0);
    }
  }, [target]);

  // Offer reload or a new tab when the sole provider takes too long.
  useEffect(() => {
    if (!target || !loading) return;
    const timer = setTimeout(() => {
      setExhausted(true);
    }, 12000);
    return () => clearTimeout(timer);
  }, [target, loading, sourceIndex]);

  function handleIframeError() {
    setLoading(false);
    setExhausted(true);
  }

  // Escape key closes the player.
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [target, onClose]);

  // Account stats: player time, and count a title as watched after 2 minutes open.
  useEffect(() => {
    if (!target) return;
    setPlayerOpen(true);
    const t = setTimeout(() => {
      void markWatched(target);
    }, 120_000);
    return () => {
      clearTimeout(t);
      setPlayerOpen(false);
    };
  }, [target]);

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

  function reloadSource() {
    setLoading(true);
    setExhausted(false);
    setReload((n) => n + 1);
  }

  function switchServer() {
    if (urls.length < 2) return;
    setLoading(true);
    setExhausted(false);
    setSourceIndex((i) => (i + 1) % urls.length);
  }

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="fixed inset-0 z-[9999] flex h-dvh w-full items-center justify-center bg-black/95"
          role="dialog"
          aria-modal="true"
          aria-label={target.title}
        >
          <button
            onClick={onClose}
            aria-label="Close player"
            className="absolute right-3 top-3 z-[10000] grid size-11 place-items-center rounded-full bg-black/60 text-white hover:bg-black/90 sm:right-6 sm:top-4"
          >
            <X className="h-8 w-8" />
          </button>

          <div className="absolute left-4 top-5 sm:left-[30px] sm:top-[24px] z-[10000] flex items-center gap-2">
            <button
              onClick={reloadSource}
              className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
            >
              <RefreshCw className="h-4 w-4" />{" "}
              <span className="sr-only sm:not-sr-only">Reload</span>
            </button>
            {urls.length > 1 && (
              <button
                onClick={switchServer}
                className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
              >
                <Server className="h-4 w-4" />{" "}
                <span className="sr-only sm:not-sr-only">
                  {onBackup ? "Main server" : "Switch server"}
                </span>
              </button>
            )}
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
            >
              <ExternalLink className="h-4 w-4" />{" "}
              <span className="sr-only sm:not-sr-only">Open in new tab</span>
            </a>
          </div>

          {isFramed ? (
            // Running inside the editor preview frame. Offer a direct,
            // top-level player link for the requested embed provider.
            <div className="flex w-[90vw] max-w-md flex-col items-center gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-8 text-center text-white">
              <p className="text-sm text-white/80">
                The player can't run inside this preview frame. Open it in a new tab to watch.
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
          ) : exhausted ? (
            <div className="flex w-[90vw] max-w-md flex-col items-center gap-4 rounded-lg border border-white/10 bg-white/[0.03] p-8 text-center text-white">
              <p className="text-sm text-white/80">
                {onBackup
                  ? "The backup player hasn't loaded either. Reload, go back to the main server or open it in a new tab."
                  : "The player hasn't loaded. Try the backup server, reload or open it in a new tab."}
              </p>
              {urls.length > 1 && (
                <button
                  onClick={switchServer}
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Server className="h-4 w-4" />{" "}
                  {onBackup ? "Back to main server" : "Try backup server"}
                </button>
              )}
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90"
              >
                <ExternalLink className="h-4 w-4" /> Open in new tab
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

              <PlayerFrame
                id="player-iframe"
                key={`${currentUrl}-${reload}`}
                src={currentUrl}
                title="PlayHub Player"
                allowFullScreen
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                referrerPolicy="origin"
                onLoad={() => setLoading(false)}
                onError={handleIframeError}
                className="aspect-video max-h-[80vh] w-screen rounded-none sm:rounded-lg border-0 bg-black md:aspect-auto md:h-[80vh] md:w-[90vw]"
              />
              {mobile && (
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute bottom-8 left-1/2 z-[10000] inline-flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg"
                >
                  <ExternalLink className="h-4 w-4" /> Stuck loading? Play full screen
                </a>
              )}
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

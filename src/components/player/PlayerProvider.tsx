import { usePlayerControls } from "@/hooks/use-player-controls";
import { usePlayerFallback } from "@/hooks/use-player-fallback";
import { useTvMode } from "@/hooks/use-tv-mode";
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
import { X, RefreshCw, ChevronDown, Server, SkipForward, Play } from "lucide-react";
import { MUSIC_OFF_KEY, MusicSettings, useMusicSettings } from "./MusicSettings";
import backgroundTrack from "@/assets/end-of-the-world.mp3";
import { nextServer, servers, sandboxFor, isVidBoltEmbed, type PlayerTarget } from "@/lib/embed";
import { useNextEpisode } from "@/hooks/use-next-episode";
import { usePlayerSources } from "@/hooks/use-player-sources";
import { ServerChoices, StreamFrame } from "./StreamFrame";
import { usePlayerTime } from "@/lib/activity";
import { useAuth } from "@/hooks/use-auth";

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
  // Each open gets a fresh iframe and load timer, even if a previous player is
  // still fading out or the viewer had changed servers.
  const [session, setSession] = useState(0);
  const openPlayer = useCallback((t: PlayerTarget) => {
    setSession((n) => n + 1);
    setTarget(t);
  }, []);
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
      <PlayerModal key={session} target={target} onClose={closePlayer} advance={setTarget} />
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
    if (!off) {
      // play() starts the request when allowed. Keep preload off on blocked origins.
      audio.preload = "none";
      const early = new AbortController();
      const stop = () => audio.pause();
      const lifecycle = new AbortController();
      for(const type of ["blur","pagehide","playhub:background"]) {
        window.addEventListener(type,stop,{signal:lifecycle.signal});
      }
      document.addEventListener("visibilitychange",()=>{ if(document.hidden) stop() },{signal:lifecycle.signal});
      const play = event => {
        if (document.hidden || !document.hasFocus() || document.documentElement.hasAttribute("data-app-hidden")) return;
        if (event?.target instanceof Element && event.target.closest("[data-start-playback]")) return;
        audio.play().then(() => early.abort(), () => {});
      };
      for (const type of ["touchend","pointerup","click","keydown"]) {
        window.addEventListener(type, play, {capture: true, passive: true, signal: early.signal});
      }
      audio.addEventListener("playhub:ready", () => {early.abort(); lifecycle.abort()}, {once:true});
      play();
    }
  }
}`;

function BackgroundMusic({ paused }: { paused: boolean }) {
  const { enabled } = useMusicSettings();
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const music = ref.current;
    if (!music) return;
    music.dispatchEvent(new Event("playhub:ready"));
    music.autoplay = false;
    if (paused || !enabled) {
      music.pause();
      return;
    }
    music.volume = musicVolume;
    const gestures = new AbortController();
    const lifecycle = new AbortController();
    music.preload = "none";
    const play = async (event?: Event) => {
      if (
        document.hidden ||
        !document.hasFocus() ||
        document.documentElement.hasAttribute("data-app-hidden")
      )
        return;
      // A first tap on Play should go straight to the movie without a burst of music.
      if (event?.target instanceof Element && event.target.closest("[data-start-playback]")) return;
      if (!music.paused) return;
      try {
        await music.play();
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
    const stop = () => music.pause();
    const sync = () => (document.hidden ? stop() : void play());
    const options = { signal: lifecycle.signal };
    for (const type of ["pagehide", "blur", "playhub:background"])
      window.addEventListener(type, stop, options);
    for (const type of ["pageshow", "focus", "playhub:foreground"])
      window.addEventListener(type, play, options);
    document.addEventListener("visibilitychange", sync, options);
    sync();
    return () => {
      lifecycle.abort();
      gestures.abort();
      // Keep the same source and playhead across movie and theatre sessions.
      music.pause();
    };
  }, [paused, enabled]);
  return (
    <>
      <audio
        data-playhub-music
        ref={ref}
        src={backgroundTrack}
        preload="none"
        suppressHydrationWarning
        loop
      />
      <script dangerouslySetInnerHTML={{ __html: startMusic }} />
    </>
  );
}

// Stop playback immediately when a closing modal starts its exit animation.
function PlayerFrame(props: ComponentProps<typeof StreamFrame>) {
  const present = useIsPresent();
  return present ? <StreamFrame {...props} /> : null;
}

function PlayerModal({
  target,
  onClose,
  advance,
}: {
  target: PlayerTarget | null;
  onClose: () => void;
  advance: (target: PlayerTarget) => void;
}) {
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sourceKey, setSourceKey] = useState<number>(servers.bolt);
  const { enabled: tv } = useTvMode();
  const { user } = useAuth();
  const switcher = useRef<HTMLButtonElement>(null);
  const chooser = useRef<HTMLDialogElement>(null);
  const { sources, pending } = usePlayerSources(target);
  const mapping = pending && sourceKey === servers.bolt && target?.mediaType === "tv";
  const current = mapping ? undefined : sources.find((s) => s.key === sourceKey);
  const upcoming = useNextEpisode(target);
  const [credits, setCredits] = useState(false);
  const [responding, setResponding] = useState(false);
  const episodeButton = useRef<HTMLButtonElement>(null);
  const prompt = !!upcoming && credits && !failed && !slow;
  const next = nextServer(sources, sourceKey);
  // Loki uses a nested player that can play normally without posting events.
  const suggesting = usePlayerFallback(
    !!next &&
      !!current &&
      (!sandboxFor(current) || sourceKey === servers.shuri || sourceKey === servers.anime) &&
      !responding &&
      !loading &&
      !failed &&
      !slow,
  );
  const controls = usePlayerControls(
    !!current && !loading && !slow && !failed && !suggesting,
    chooser,
    switcher,
  );
  const onStatus = useCallback((nearEnd: boolean) => {
    // A ready/play event can precede iframe load (some media never finish loading).
    setLoading(false);
    setSlow(false);
    setResponding(true);
    setCredits(nearEnd);
  }, []);
  useEffect(() => {
    if (!prompt || chooser.current?.open) return;
    if (document.fullscreenElement?.id === "player-iframe") {
      void document.exitFullscreen().catch(() => {});
    }
    if (tv) episodeButton.current?.focus({ preventScroll: true });
  }, [prompt, tv]);
  const reportError = useCallback(() => {
    setFailed(true);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!target || !loading) return;
    const timer = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(timer);
  }, [target, loading, sourceKey, reload]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !chooser.current?.open) onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [target, onClose]);

  useEffect(() => {
    if (!tv || !target) return;
    const previous = document.activeElement;
    switcher.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [tv, target]);

  usePlayerTime(
    target,
    () => !!current && !loading && !slow && !failed,
    !!current && !isVidBoltEmbed(current),
  );

  function select(key: number) {
    chooser.current?.close();
    setLoading(true);
    setSlow(false);
    setFailed(false);
    setCredits(false);
    setResponding(false);
    setSourceKey(key);
    setReload((n) => n + 1);
  }

  function playNext() {
    if (!upcoming) return;
    // A provider-specific source can disappear at a season boundary.
    // Keep general providers and reset an unavailable mapping to the default.
    select(sourceKey);
    advance(upcoming);
  }
  useEffect(() => {
    if (target && !pending && !current && sourceKey !== servers.bolt) setSourceKey(servers.bolt);
  }, [target, current, pending, sourceKey]);

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="fixed inset-0 z-[9999] flex h-dvh w-full flex-col bg-black text-white"
          data-tv-player
          data-remote-ready={(!!current && !loading && !slow && !failed) || undefined}
          data-episode-prompt={prompt || undefined}
          data-player-idle={controls.hidden || undefined}
          onPointerMove={controls.wake}
          onPointerDown={controls.wake}
          onFocusCapture={controls.wake}
          role="dialog"
          aria-modal="true"
          aria-label={target.title ?? "PlayHub player"}
        >
          <div
            role="toolbar"
            aria-label="Player controls"
            className="player-toolbar absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-3"
          >
            <button
              type="button"
              onClick={() => {
                chooser.current?.showModal();
                controls.wake();
              }}
              ref={switcher}
              aria-haspopup="dialog"
              aria-label={"Switch server, " + (current?.name ?? "unavailable")}
              className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 text-sm font-semibold hover:bg-white/10"
            >
              <Server className="size-4 shrink-0 text-primary" />
              <span className="truncate">{current?.name ?? "Switch server"}</span>
              <ChevronDown className="size-4 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => select(sourceKey)}
              aria-label="Reload player"
              className="grid size-11 shrink-0 place-items-center rounded-full bg-white/5 hover:bg-white/10"
            >
              <RefreshCw className="size-4" />
            </button>
            {next && (
              <button
                type="button"
                aria-label={"Try next server, " + next.name}
                title={"Try " + next.name}
                onClick={() => select(next.key)}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-white/5 hover:bg-white/10"
              >
                <SkipForward className="size-4" />
              </button>
            )}
            {upcoming && !prompt && (
              <button
                type="button"
                aria-label="Next episode"
                title={"Next episode · S" + upcoming.season + " E" + upcoming.episode}
                onClick={playNext}
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-white/10 px-3 text-sm font-semibold hover:bg-white/20"
              >
                <Play className="size-4" fill="currentColor" />
                <span className="hidden sm:inline">Next episode</span>
              </button>
            )}
            {tv &&
              !loading &&
              !slow &&
              /PlayHubTV\/(?:1\.[3-9]|[2-9])/.test(navigator.userAgent) && (
                <span className="ml-auto text-sm text-zinc-200">
                  ↓ Controls · OK Select · Back Exit
                </span>
              )}
            <button
              onClick={onClose}
              aria-label="Close player"
              className="ml-auto grid size-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20"
            >
              <X className="size-6" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center">
            {current && !failed && (
              <PlayerFrame
                key={sourceKey + "-" + reload}
                source={current}
                target={target}
                userId={user?.id}
                title={target.title ?? "PlayHub Player"}
                onLoad={() => {
                  setLoading(false);
                  setSlow(false);
                }}
                onError={reportError}
                onStatus={onStatus}
                className="aspect-video max-h-full w-full border-0 bg-black landscape:h-full"
              />
            )}
            {loading && !slow && current && (
              <div
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black"
                role="status"
              >
                <div className="size-10 animate-spin rounded-full border-2 border-white/20 border-t-primary" />
                <span className="text-sm text-white/80">Loading {current.name}…</span>
              </div>
            )}
            {suggesting && next && current && (
              <div
                data-player-fallback-panel
                className="absolute inset-x-0 top-[max(4.75rem,17%)] mx-auto flex w-fit max-w-[95%] flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/15 bg-zinc-950/95 p-2 pl-4 text-center text-sm shadow-xl"
              >
                <span>{current.name} not playing?</span>
                <button
                  data-player-fallback
                  type="button"
                  onClick={() => select(next.key)}
                  className="min-h-11 rounded-full bg-primary px-4 font-bold text-black"
                >
                  Try {next.name}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResponding(true);
                    if (tv) switcher.current?.focus({ preventScroll: true });
                  }}
                  aria-label={"Stay on " + current.name}
                  className="grid size-11 place-items-center rounded-full bg-white/10"
                >
                  <X className="size-4" />
                </button>
              </div>
            )}
            {prompt && (
              <div className="absolute bottom-[17%] right-[5%] z-20 flex items-center gap-2">
                <button
                  ref={episodeButton}
                  type="button"
                  data-next-episode
                  onClick={playNext}
                  className="inline-flex min-h-12 items-center gap-3 rounded-full bg-primary px-5 py-3 font-bold text-primary-foreground shadow-xl"
                >
                  <Play className="size-5" fill="currentColor" />
                  Next episode{" "}
                  <span className="text-sm opacity-75">
                    S{upcoming.season} E{upcoming.episode}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Keep watching"
                  onClick={() => setCredits(false)}
                  className="grid size-11 place-items-center rounded-full bg-black/85 text-white"
                >
                  <X className="size-5" />
                </button>
              </div>
            )}
            {(failed || slow || (!current && !mapping)) && (
              <div
                className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black p-4 text-center"
                role="status"
              >
                <p>
                  {failed && current
                    ? current.name + " couldn't play this title."
                    : current
                      ? current.name + " is taking longer than expected."
                      : "This title is unavailable."}
                </p>
                {next && (
                  <button
                    onClick={() => select(next.key)}
                    className="rounded-full bg-primary px-5 py-3 text-sm font-bold text-black"
                  >
                    Try {next.name}
                  </button>
                )}
              </div>
            )}
          </div>
          {/* Pointer events inside the embed never bubble to the host. Leave only
              the top edge available to bring the bar back over full-size video. */}
          {controls.hidden && (
            <div
              aria-hidden
              className="player-wake-edge absolute inset-x-0 top-0 z-10"
              onPointerDown={(event) => event.preventDefault()}
            />
          )}
          <dialog
            onClose={controls.wake}
            ref={chooser}
            aria-label="Playback servers"
            className="fixed inset-0 m-auto max-h-[88dvh] w-[min(92vw,26rem)] overflow-y-auto rounded-3xl border border-white/10 bg-zinc-950 p-5 text-white backdrop:bg-black/80"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xl font-bold">Switch server</h2>
              <button
                type="button"
                onClick={() => chooser.current?.close()}
                aria-label="Close servers"
                className="grid size-10 place-items-center rounded-full bg-white/5"
              >
                <X className="size-5" />
              </button>
            </div>
            <ServerChoices sources={sources} active={sourceKey} select={select} />
            <p className="mt-4 text-xs text-muted-foreground">
              Try Cineverse Loki if a player opens new tabs. Servers may show ads inside the video.
            </p>
          </dialog>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

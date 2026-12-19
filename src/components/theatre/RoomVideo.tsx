import { useEffect, useRef, useState } from "react";
import { correction, positionAt, type Show } from "@/lib/theatre-sync";

// Each browser decodes its own copy. Only the host publishes media events.
// Keep the player mounted between the lobby and show so it can buffer in advance.
export function RoomVideo({
  url,
  show,
  active,
  host,
  muted,
  offset,
  onSample,
}: {
  url: string;
  show: Show;
  active: boolean;
  host: boolean;
  muted: boolean;
  offset: number;
  onSample: (position: number, playing: boolean) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const sample = useRef(onSample);
  sample.current = onSample;

  useEffect(() => {
    const v = ref.current;
    if (!v || active) return;
    v.pause();
    if (v.currentTime) v.currentTime = 0;
    setBlocked(false);
  }, [active]);

  useEffect(() => {
    const v = ref.current;
    if (!v || !active || !host) return;
    let disposed = false;
    const report = () => sample.current(v.currentTime, !v.paused && !v.ended && v.readyState >= 3);
    const hold = () => sample.current(v.currentTime, false);
    const heartbeat = setInterval(() => {
      if (!v.paused && !v.seeking) report();
    }, 5000);
    const events = ["playing", "pause", "seeked", "ended"];
    events.forEach((name) => v.addEventListener(name, report));
    v.addEventListener("waiting", hold);
    v.addEventListener("error", hold);
    void v.play().catch(() => {
      if (!disposed) {
        hold();
        if (!v.error) setBlocked(true);
      }
    });
    return () => {
      disposed = true;
      clearInterval(heartbeat);
      events.forEach((name) => v.removeEventListener(name, report));
      v.removeEventListener("waiting", hold);
      v.removeEventListener("error", hold);
    };
  }, [host, active, retry]);

  useEffect(() => {
    const v = ref.current;
    if (!v || host || !active) return;
    let disposed = false;
    let pending = false;
    const sync = () => {
      if (v.error || v.readyState < 1 || v.seeking || !Number.isFinite(v.duration)) return;
      const goal = Math.min(v.duration, positionAt(show, Date.now() + offset));
      const playing = show.playing && goal < v.duration;
      const adjustment = correction(goal - v.currentTime, playing);
      if (adjustment.seek) v.currentTime = goal;
      if (v.playbackRate !== adjustment.speed) v.playbackRate = adjustment.speed;
      if (!playing) {
        if (!v.paused) v.pause();
        setBlocked(false);
      } else if (v.paused && !blocked && !pending) {
        pending = true;
        void v
          .play()
          .catch((err) => {
            if (!disposed && err.name === "NotAllowedError") setBlocked(true);
          })
          .finally(() => {
            pending = false;
          });
      }
    };
    const interval = setInterval(sync, 500);
    v.addEventListener("loadedmetadata", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      disposed = true;
      clearInterval(interval);
      v.removeEventListener("loadedmetadata", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [show, active, offset, host, blocked, retry]);

  const resume = () => {
    const v = ref.current;
    if (!v) return;
    if (!host) v.currentTime = Math.min(v.duration, positionAt(show, Date.now() + offset));
    void v
      .play()
      .then(() => setBlocked(false))
      .catch(() => setBlocked(true));
  };
  const button = "rounded-full bg-white/90 px-8 py-4 text-4xl font-semibold text-black";
  return (
    <div className={active ? "absolute inset-0 bg-black" : "hidden"}>
      <video
        key={retry}
        ref={ref}
        className="h-full w-full object-contain"
        src={url}
        preload="auto"
        muted={muted}
        playsInline
        controls={host}
        controlsList="noplaybackrate"
        onRateChange={(e) => {
          if (host && e.currentTarget.playbackRate !== 1) e.currentTarget.playbackRate = 1;
        }}
        onPlaying={() => setBlocked(false)}
        onError={() => setFailed(true)}
      />
      {failed ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-8 bg-black p-12 text-center text-4xl">
          This video couldn’t load. Check the link and video format.
          <button
            className={button}
            onClick={() => {
              setFailed(false);
              setBlocked(false);
              setRetry((n) => n + 1);
            }}
          >
            Retry
          </button>
        </div>
      ) : blocked ? (
        <div className="absolute inset-0 grid place-items-center bg-black/60">
          <button className={button} onClick={resume}>
            Tap to play
          </button>
        </div>
      ) : null}
    </div>
  );
}

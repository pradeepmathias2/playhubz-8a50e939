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
  onStream,
}: {
  url: string;
  show: Show;
  active: boolean;
  host: boolean;
  muted: boolean;
  offset: number;
  onStream?: (stream: MediaStream | null) => void;
  onSample: (position: number, playing: boolean) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cors, setCors] = useState(!url.startsWith("blob:"));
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
    const report = () =>
      sample.current(v.currentTime, !v.paused && !v.ended && !v.seeking && v.readyState >= 3);
    const hold = () => sample.current(v.currentTime, false);
    const heartbeat = setInterval(() => {
      if (!v.paused && !v.seeking) report();
    }, 2000);
    const events = ["playing", "pause", "seeked", "ended", "seeking"];
    events.forEach((name) => v.addEventListener(name, report));
    v.addEventListener("waiting", hold);
    v.addEventListener("error", hold);
    let stream: MediaStream | undefined;
    const publishStream = () => {
      if (!onStream || stream) return;
      try {
        stream = (v as HTMLVideoElement & { captureStream: () => MediaStream }).captureStream();
        const publish = () => onStream(stream ?? null);
        stream.onaddtrack = stream.onremovetrack = publish;
        publish();
      } catch {
        v.pause();
        setFailed(true);
      }
    };
    if (onStream) v.addEventListener("playing", publishStream);
    void v.play().catch(() => {
      if (!disposed) {
        hold();
        if (!v.error) setBlocked(true);
      }
    });
    return () => {
      disposed = true;
      clearInterval(heartbeat);
      v.removeEventListener("playing", publishStream);
      if (stream) {
        stream.onaddtrack = stream.onremovetrack = null;
        onStream?.(null);
        stream.getTracks().forEach((track) => track.stop());
      }
      events.forEach((name) => v.removeEventListener(name, report));
      v.removeEventListener("waiting", hold);
      v.removeEventListener("error", hold);
    };
  }, [host, active, retry, onStream]);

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
    const interval = setInterval(sync, 300);
    v.addEventListener("loadedmetadata", sync);
    v.addEventListener("canplay", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      disposed = true;
      clearInterval(interval);
      v.removeEventListener("loadedmetadata", sync);
      v.removeEventListener("canplay", sync);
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
  const button = "rounded-full bg-white/90 px-8 py-4 text-[3cqw] font-semibold text-black";
  return (
    <div className={active ? "absolute inset-0 bg-black" : "hidden"}>
      <video
        key={retry}
        ref={ref}
        className="h-full w-full object-contain"
        crossOrigin={cors ? "anonymous" : undefined}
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
        onError={() => {
          if (cors) {
            // Media-only hosts may forbid frame sampling but still allow playback.
            setCors(false);
            setRetry((n) => n + 1);
          } else setFailed(true);
        }}
      />
      {failed ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-8 bg-black p-12 text-center text-[3cqw]">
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

// A local file never leaves the host as a URL. Guests receive only its live
// video and audio tracks, with their own volume and a browser autoplay fallback.
export function FileReceiver({
  stream,
  muted,
  reconnect,
  show,
  offset,
}: {
  stream: MediaStream | null;
  muted: boolean;
  reconnect: () => void;
  show: Show;
  offset: number;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [slow, setSlow] = useState(false);
  const [copy, setCopy] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (copy) URL.revokeObjectURL(copy);
    },
    [copy],
  );
  useEffect(() => {
    if (!waiting || blocked || copy) return;
    const timer = window.setTimeout(() => setSlow(true), 10000);
    return () => window.clearTimeout(timer);
  }, [waiting, blocked, copy, stream]);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    setSlow(false);
    v.srcObject = stream;
    setWaiting(true);
    setBlocked(false);
    if (!stream) return;
    let disposed = false;
    void v.play().catch(() => {
      if (!disposed) setBlocked(true);
    });
    return () => {
      disposed = true;
      v.srcObject = null;
    };
  }, [stream]);
  if (copy)
    return (
      <RoomVideo
        key={copy}
        url={copy}
        show={show}
        active
        host={false}
        muted={muted}
        offset={offset}
        onSample={() => {}}
      />
    );
  return (
    <div className="absolute inset-0 bg-black">
      <video
        playsInline
        muted={muted}
        ref={video}
        className="size-full object-contain"
        onPlaying={() => {
          setWaiting(false);
          setBlocked(false);
        }}
      />
      {(blocked || waiting) && (
        <div className="absolute inset-0 grid place-items-center text-[3cqw]">
          {blocked ? (
            <button
              onClick={() => void video.current?.play().catch(() => setBlocked(true))}
              className="rounded-full bg-white px-8 py-4 text-black"
            >
              Tap to play
            </button>
          ) : slow ? (
            <div className="grid justify-items-center gap-6 text-center">
              <p>Video connection is slow. Try reconnecting or sync a copy of the same file.</p>
              <button className="rounded-full bg-white px-8 py-4 text-black" onClick={reconnect}>
                Reconnect video
              </button>
              <label className="cursor-pointer rounded-full border border-white/30 px-8 py-4 focus-within:ring-2 focus-within:ring-primary">
                Sync my copy
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) setCopy(URL.createObjectURL(file));
                  }}
                />
              </label>
            </div>
          ) : (
            "Connecting to the host’s video…"
          )}
        </div>
      )}
    </div>
  );
}

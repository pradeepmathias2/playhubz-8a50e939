import { useEffect, useRef, useState } from "react";

export function HostScreen({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [live, setLive] = useState(false);
  const [needTap, setNeedTap] = useState(false);
  const [volume, setVolume] = useState(1);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    setLive(false);
    setNeedTap(false);
    if (!stream) return;
    let disposed = false;
    const check = () => {
      const track = stream.getVideoTracks()[0];
      setLive(
        !!track &&
          !track.muted &&
          track.readyState === "live" &&
          video.readyState >= 2 &&
          !video.paused,
      );
    };
    const play = async () => {
      try {
        await video.play();
      } catch (err) {
        if (disposed || !(err instanceof DOMException && err.name === "NotAllowedError")) return;
        video.muted = true;
        setNeedTap(true);
        await video.play().catch(() => {});
      }
      if (!disposed) check();
    };
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    const watch = (track: MediaStreamTrack) => {
      for (const event of ["unmute", "mute", "ended"])
        track.addEventListener(event, check, options);
    };
    stream.getTracks().forEach(watch);
    stream.addEventListener(
      "addtrack",
      (event) => {
        watch(event.track);
        void play();
      },
      options,
    );
    for (const event of ["playing", "pause", "loadeddata", "emptied"])
      video.addEventListener(event, check, options);
    video.muted = false;
    video.srcObject = stream;
    void play();
    return () => {
      disposed = true;
      listeners.abort();
      video.srcObject = null;
    };
  }, [stream]);
  return (
    <div className="relative h-full w-full bg-black" data-host-screen={live ? "live" : "waiting"}>
      <video
        ref={ref}
        autoPlay
        playsInline
        className="h-full w-full object-contain"
        style={{ opacity: live ? 1 : 0 }}
      />
      {!live && (
        <p role="status" className="absolute inset-0 grid place-items-center text-4xl">
          Connecting to the host’s screen…
        </p>
      )}
      {needTap && live && (
        <button
          type="button"
          onClick={() => {
            const v = ref.current;
            if (!v) return;
            v.muted = false;
            void v
              .play()
              .then(() => setNeedTap(false))
              .catch(() => {
                v.muted = true;
              });
          }}
          className="absolute bottom-16 left-1/2 -translate-x-1/2 rounded-full bg-primary px-8 py-4 text-3xl font-semibold text-black"
        >
          Tap for movie sound
        </button>
      )}
      {live && (
        <label className="absolute bottom-4 right-4 flex items-center gap-3 rounded-full bg-black/60 px-4 py-2 text-xl text-white opacity-60 hover:opacity-100 focus-within:opacity-100">
          Movie volume
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => {
              setVolume(e.target.valueAsNumber);
              if (ref.current) ref.current.volume = e.target.valueAsNumber;
            }}
          />
        </label>
      )}
    </div>
  );
}

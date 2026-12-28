import { useTvMode } from "@/hooks/use-tv-mode";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { type View } from "@/components/theatre/TheatreScene";
import { SafeTheatreScene } from "@/components/theatre/SafeTheatreScene";
import { usePlayerTime } from "@/lib/activity";
import { usePlayer } from "@/components/player/PlayerProvider";
import { toast } from "sonner";
import {
  ArrowLeft,
  Copy,
  Maximize2,
  Minimize2,
  Lightbulb,
  Mic,
  MicOff,
  Play,
  Users,
  Volume2,
  VolumeX,
  RotateCcw,
  Expand,
  Shrink,
  Timer,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cachedRoom, findRoom, type TheatreRoom } from "@/lib/theatre";
import { usePlayerSources } from "@/hooks/use-player-sources";
import { servers } from "@/lib/embed";
import { StreamFrame } from "@/components/player/StreamFrame";
import { FileReceiver, RoomVideo } from "@/components/theatre/RoomVideo";
import { RoomSource } from "@/components/theatre/RoomSource";
import {
  IDLE,
  RoomClock,
  launch,
  validShow,
  sampleShow,
  positionAt,
  type Show,
} from "@/lib/theatre-sync";
import { VoiceMesh } from "@/lib/theatre-voice";
import { useQuery } from "@tanstack/react-query";
import { getDetails } from "@/lib/tmdb.functions";
import { backdropUrl } from "@/lib/tmdb";

export const Route = createFileRoute("/theatre/$code")({
  ssr: false,
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Virtual Theatre — PlayHub" },
      {
        name: "description",
        content:
          "A 3D virtual cinema room on PlayHub: watch together, look around and talk with friends.",
      },
      { property: "og:title", content: "Virtual Theatre — PlayHub" },
      { property: "og:description", content: "Join my PlayHub theatre and watch together." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TheatrePage,
});

interface Member {
  id: string;
  vid: string;
  name: string;
  mic: boolean;
  ready: boolean;
  host: boolean;
  show?: Show;
}
function TheatrePage() {
  const { code } = Route.useParams();
  return <RoomLookup key={code} code={code} />;
}

function RoomLookup({ code }: { code: string }) {
  const { user, loading } = useAuth();
  const [lookupError, setLookupError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [room, setRoom] = useState<TheatreRoom | null | undefined>(() => cachedRoom(code));

  useEffect(() => {
    if (!user || cachedRoom(code)) return;
    let cancelled = false;
    setLookupError(false);
    findRoom(code)
      .then((current) => {
        if (!cancelled) setRoom(current);
      })
      .catch(() => {
        if (!cancelled) setLookupError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [code, user, attempt]);
  const handleClosed = useCallback(() => {
    setRoom(null);
    toast("The host closed this theatre. The movie and voice chat have stopped.");
  }, []);

  if (!loading && !user) {
    return (
      <Centered>
        <p className="text-foreground">Sign in to enter this theatre.</p>
        <Link
          to="/auth"
          search={{ redirect: `/theatre/${code}` }}
          className="mt-4 rounded-full bg-gradient-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
        >
          Sign in
        </Link>
      </Centered>
    );
  }
  if (lookupError)
    return (
      <Centered>
        <p>Couldn’t reach this theatre.</p>
        <button className="mt-4 px-4 py-3 text-primary" onClick={() => setAttempt((n) => n + 1)}>
          Retry
        </button>
      </Centered>
    );
  if (room === undefined || !user)
    return (
      <Centered>
        <p className="text-muted-foreground">Opening the doors…</p>
      </Centered>
    );
  if (room === null) {
    return (
      <Centered>
        <p className="text-foreground">No theatre with code {code}.</p>
        <Link to="/theatre" className="mt-4 text-primary underline">
          Try another code
        </Link>
      </Centered>
    );
  }
  return (
    <Theatre
      key={user.id}
      room={room}
      userId={user.id}
      userName={
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        (room.host_id === user.id ? "Host" : "Guest")
      }
      onClosed={handleClosed}
    />
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
      {children}
    </div>
  );
}

function Theatre({
  room,
  userId,
  userName,
  onClosed,
}: {
  room: TheatreRoom;
  userId: string;
  userName: string;
  onClosed: () => void;
}) {
  const isHost = room.host_id === userId;
  const [show, setShow] = useState<Show>(() =>
    isHost ? { ...IDLE, source: servers.bolt, at: Date.now() } : IDLE,
  );
  const [choosing, setChoosing] = useState(false);
  const [selectedManual, setSelectedManual] = useState(false);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<MediaStream | null>(null);
  useEffect(
    () => () => {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    },
    [fileUrl],
  );
  const nativeUrl = isHost && show.mode === "file" ? fileUrl : show.video;
  const manual = !show.mode && !show.video;
  const [synced, setSynced] = useState(false);
  const started = show.started;
  const [offset, setOffset] = useState(0);
  const [approved, setApproved] = useState<string | null>(null);
  const [readyUp, setReadyUp] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [launched, setLaunched] = useState(0);
  const canLoad = !show.video || isHost || approved === show.video;
  const playing = started && launched === show.startAt && canLoad;
  useEffect(() => {
    if (!started) {
      setRemaining(0);
      setLaunched(0);
      return;
    }
    if (launched === show.startAt) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const left = Math.max(0, show.startAt - Date.now() - offset);
      setRemaining(Math.ceil(left / 1000));
      if (!left) setLaunched(show.startAt);
      else timer = setTimeout(tick, Math.min(left, 150));
    };
    tick();
    return () => clearTimeout(timer);
  }, [started, show.startAt, offset, launched]);
  const [micPending, setMicPending] = useState(false);
  const [connected, setConnected] = useState<string[]>([]);
  const [online, setOnline] = useState(false);
  const [mic, setMic] = useState(false);
  const silent = started || mic;
  const { setTheatrePlaying } = usePlayer();
  useEffect(() => {
    if (!silent) return;
    setTheatrePlaying(true);
    return () => setTheatrePlaying(false);
  }, [silent, setTheatrePlaying]);
  const [ready, setReady] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const guests = members.filter((m) => !m.host);
  const hasGuests = guests.length > 0;
  const readyCount = guests.filter((m) => m.ready).length;
  const [speaker, setSpeaker] = useState(true);
  const [zoomed, setZoomed] = useState(false);
  const mediaType = room.media_type === "tv" ? "tv" : "movie";
  const { data: details } = useQuery({
    queryKey: ["details", mediaType, room.tmdb_id],
    queryFn: () => getDetails({ data: { id: room.tmdb_id, mediaType } }),
    retry: false,
  });
  const backdrop = backdropUrl(details?.backdropPath ?? null, "w1280");
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const voiceRef = useRef<VoiceMesh | null>(null);
  const shareFile = useCallback(
    (stream: MediaStream | null) => voiceRef.current?.setMovie(stream),
    [],
  );
  const voiceIdRef = useRef("");
  const sessionIds = useRef(new Set<string>());
  const stateRef = useRef({ mic: false, show: IDLE, ready: false });
  stateRef.current = { mic, show, ready: isHost || (canLoad && readyUp) };

  // Realtime: presence (members), show control, voice signalling.
  useEffect(() => {
    let disposed = false;
    let requestState: ReturnType<typeof setTimeout> | undefined;
    let clockRetry: ReturnType<typeof setTimeout> | undefined;
    let hostGone: ReturnType<typeof setTimeout> | undefined;
    let lastVerified = 0;
    let verification: Promise<boolean> | null = null;
    // Room deletion is authoritative. Signals are held until the room is known
    // to exist, and the periodic check also revokes an already-active WebRTC mesh.
    const verifyRoomOpen = (force = false): Promise<boolean> => {
      if (disposed) return Promise.resolve(false);
      if (!force && Date.now() - lastVerified < 4000) return Promise.resolve(true);
      if (verification) return verification;
      verification = findRoom(room.code, true)
        .then((current) => {
          lastVerified = Date.now();
          const valid = current?.host_id === room.host_id;
          if (!valid && !disposed) onClosed();
          return valid;
        })
        .catch(() => true)
        .finally(() => {
          verification = null;
        });
      return verification;
    };
    const roomCheck = setInterval(() => void verifyRoomOpen(true), 5000);
    const channel = supabase.channel(`theatre-${room.code}`, {
      config: { presence: { key: userId }, broadcast: { self: false } },
    });
    // Each tab gets its own voice id so a second tab of the same account can't hijack the audio link.
    const voiceId = `${userId}:${Math.random().toString(36).slice(2, 10)}`;
    const voice = new VoiceMesh(voiceId, channel, room.host_id);
    voice.onMovie = setIncoming;
    voiceIdRef.current = voiceId;
    const clock = new RoomClock();
    const ping = () => {
      if (!isHost && !disposed)
        void channel.send({
          type: "broadcast",
          event: "clock",
          payload: { from: voiceId, sent: Date.now() },
        });
    };
    // A delayed heartbeat must not undo a newer launch, pause, seek or stop.
    const applyShow = (s: Show) => {
      if (!validShow(s)) return;
      clearTimeout(hostGone);
      hostGone = undefined;
      setSynced(true);
      setShow((cur) => (s.at > cur.at ? s : cur));
    };
    const sendShow = () => {
      void channel.send({
        type: "broadcast",
        event: "show",
        payload: { from: userId, session: voiceId, show: stateRef.current.show },
      });
    };
    channelRef.current = channel;
    voiceRef.current = voice;
    voice.onConnected = (ids) => {
      if (!disposed) setConnected(ids);
    };
    voice.onAudioBlocked = () => {
      if (disposed) return;
      voice.setSpeaker(false);
      setSpeaker(false);
    };
    voice.onMicEnded = () => {
      if (disposed) return;
      setMic(false);
      void channel.track({
        vid: voiceId,
        name: userName,
        mic: false,
        ready: stateRef.current.ready,
        host: isHost,
        show: isHost ? stateRef.current.show : undefined,
      });
      toast("Microphone disconnected.");
    };
    channel
      .on("presence", { event: "sync" }, () => {
        if (disposed) return;
        const state = channel.presenceState<Omit<Member, "id">>();
        const list: Member[] = Object.entries(state).flatMap(([id, metas]) =>
          metas
            .filter((m) => typeof m.vid === "string" && m.vid.startsWith(id + ":"))
            .map((m) => ({
              ...m,
              id,
              name: typeof m.name === "string" ? m.name : "Guest",
              host: id === room.host_id,
            })),
        );
        const hostArrived = list.some((m) => m.host && !sessionIds.current.has(m.vid));
        sessionIds.current = new Set(list.map((m) => m.vid));
        if (hostArrived && !isHost) {
          ping();
          // Remeasure after the first render and the initial WebRTC offers.
          clearTimeout(clockRetry);
          clockRetry = setTimeout(ping, 2400);
        }
        setMembers(list);
        // A reconnect can briefly reset the presence list. Keep an approved
        // player mounted until the host is actually gone.
        if (!isHost && !list.some((m) => m.host) && !hostGone) {
          hostGone = setTimeout(() => {
            setSynced(false);
            setApproved(null);
            setReadyUp(false);
            setShow(IDLE);
            setOffset(0);
            hostGone = undefined;
          }, 4500);
        }
        // The host may have several tabs; trust the newest show state, not the first entry.
        const hostMetas = list.filter((m) => m.host);
        const newest = hostMetas
          .map((m) => m.show)
          .filter(validShow)
          .sort((a, b) => b.at - a.at)[0];
        if (!isHost && newest) applyShow(newest);
        if (isHost && list.some((m) => !m.host)) sendShow();
        void voice.syncMembers([...sessionIds.current]);
      })
      .on("broadcast", { event: "show" }, ({ payload }) => {
        if (
          disposed ||
          isHost ||
          payload?.from !== room.host_id ||
          !sessionIds.current.has(payload.session) ||
          !payload.session.startsWith(room.host_id + ":")
        )
          return;
        applyShow(payload.show as Show);
      })
      .on("broadcast", { event: "clock" }, ({ payload }) => {
        if (
          disposed ||
          !isHost ||
          !Number.isFinite(payload?.sent) ||
          !sessionIds.current.has(payload.from)
        )
          return;
        void channel.send({
          type: "broadcast",
          event: "time",
          payload: {
            from: voiceId,
            to: payload.from,
            sent: payload.sent,
            host: Date.now(),
            show: stateRef.current.show,
          },
        });
      })
      .on("broadcast", { event: "time" }, ({ payload }) => {
        if (
          disposed ||
          isHost ||
          payload?.to !== voiceId ||
          !sessionIds.current.has(payload.from) ||
          !payload.from.startsWith(room.host_id + ":")
        )
          return;
        clock.observe(payload.sent, Date.now(), payload.host);
        setOffset(clock.offset);
        applyShow(payload.show);
      })
      .on("broadcast", { event: "need-state" }, () => {
        if (!disposed && isHost) sendShow();
      })
      .on("broadcast", { event: "closed" }, () => {
        void verifyRoomOpen(true);
      })
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "theatre_rooms",
          filter: `code=eq.${room.code}`,
        },
        () => {
          void verifyRoomOpen(true);
        },
      )
      .on("broadcast", { event: "signal" }, ({ payload }) => {
        if (payload?.to !== voiceId || disposed) return;
        void verifyRoomOpen().then((open) => {
          if (open && !disposed && sessionIds.current.has(payload.from))
            void voice.handleSignal(payload.from, payload.data).catch(() => {
              /* Audio can be unavailable independently of playback. */
            });
        });
      })
      .subscribe((status) => {
        if (disposed) return;
        setOnline(status === "SUBSCRIBED");
        if (status !== "SUBSCRIBED") return;
        void channel.track({
          vid: voiceId,
          name: userName,
          mic: stateRef.current.mic,
          ready: stateRef.current.ready,
          host: isHost,
          show: isHost ? stateRef.current.show : undefined,
        });
        if (!isHost) {
          ping();
          void channel.send({ type: "broadcast", event: "need-state", payload: { from: userId } });
          // Ask again shortly in case the host was still connecting.
          clearTimeout(requestState);
          // The clock reply includes the host's latest snapshot.
          requestState = setTimeout(ping, 1000);
        }
      });

    const resync = () => {
      if (document.hidden || disposed) return;
      if (isHost) sendShow();
      else ping();
    };
    const clockTimer = isHost ? undefined : setInterval(ping, 10000);
    window.addEventListener("online", resync);
    document.addEventListener("visibilitychange", resync);
    return () => {
      disposed = true;
      clearInterval(clockTimer);
      clearTimeout(hostGone);
      window.removeEventListener("online", resync);
      document.removeEventListener("visibilitychange", resync);
      clearInterval(roomCheck);
      clearTimeout(requestState);
      clearTimeout(clockRetry);
      voiceRef.current = null;
      voice.destroy();
      void supabase.removeChannel(channel);
    };
  }, [room.code, room.host_id, userId, userName, isHost, onClosed]);

  const retrack = useCallback(
    (patch: Partial<{ mic: boolean; show: Show; ready: boolean }>) => {
      const s = { ...stateRef.current, ...patch };
      void channelRef.current?.track({
        vid: voiceIdRef.current,
        name: userName,
        mic: s.mic,
        ready: s.ready,
        host: isHost,
        show: isHost ? s.show : undefined,
      });
    },
    [isHost, userName],
  );

  useEffect(() => {
    if (!isHost && !canLoad && readyUp) {
      setReadyUp(false);
      retrack({ ready: false });
    }
  }, [isHost, canLoad, readyUp, retrack]);

  const publish = (next: Show, presence = true) => {
    if (!isHost) return;
    stateRef.current.show = next;
    setShow(next);
    void channelRef.current?.send({
      type: "broadcast",
      event: "show",
      payload: { from: userId, session: voiceIdRef.current, show: next },
    });
    if (presence) retrack({ show: next });
  };
  const listen = (on: boolean) => {
    voiceRef.current?.setSpeaker(on);
    setSpeaker(on);
  };
  const markReady = (value: boolean) => {
    if (value && show.video) setApproved(show.video);
    setReadyUp(value);
    retrack({ ready: value });
  };
  const nextRevision = () => Math.max(Date.now(), stateRef.current.show.at + 1);
  const chooseSource = (source: number, video: string | null, mode?: Show["mode"]) => {
    if (mode !== "file") setFileUrl(null);
    setSelectedManual(!video && !mode);
    if (started && manual && !video && !mode) {
      if (source !== show.source) publish(launch({ ...show, source }, Date.now(), hasGuests));
      return;
    }
    publish({ ...IDLE, source, video, mode, at: nextRevision() });
  };
  const selectFile = (file: File) => {
    setFileUrl(URL.createObjectURL(file));
    chooseSource(0, null, "file");
  };
  const toggleShow = () => {
    if (!started && hasGuests && manual && !selectedManual) {
      setChoosing(true);
      return;
    }
    if (started) {
      publish({
        ...IDLE,
        source: show.source,
        video: show.video,
        mode: show.mode,
        at: nextRevision(),
      });
    } else {
      publish(launch(show, Date.now(), hasGuests));
    }
  };
  const sample = (position: number, moving: boolean, rate?: number) => {
    const current = stateRef.current.show;
    if (current.startAt !== show.startAt || (!current.video && !current.mode)) return;
    const next = sampleShow(current, position, moving, Date.now(), rate);
    if (next !== current) publish(next, false);
  };

  // Host re-sends the show state so everyone converges, even after a dropped message.
  useEffect(() => {
    if (!isHost) return;
    if (!online || !hasGuests) return;
    const t = setInterval(() => {
      const s = stateRef.current.show;
      void channelRef.current?.send({
        type: "broadcast",
        event: "show",
        payload: { from: userId, session: voiceIdRef.current, show: s },
      });
    }, 3000);
    return () => clearInterval(t);
  }, [isHost, userId, online, hasGuests]);
  useEffect(() => {
    const t = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const toggleMic = async () => {
    const voice = voiceRef.current;
    if (!voice || micPending) return;
    setMicPending(true);
    try {
      const next = await voice.setMic(!mic);
      if (voice !== voiceRef.current) return;
      stateRef.current.mic = next;
      setMic(next);
      retrack({ mic: next });
    } catch {
      toast("Microphone unavailable. Check your device and browser permission.");
    } finally {
      setMicPending(false);
    }
  };

  const toggleSpeaker = () => listen(!speaker);

  // Look around: drag, touch, arrow keys. The 3D camera eases toward this target every frame.
  const view = useRef<View>({ yaw: 0, pitch: 0 });
  const rotate = (dYaw: number, dPitch: number) => {
    const v = view.current;
    v.yaw += dYaw;
    v.invalidate?.();
    v.pitch = Math.max(-35, Math.min(35, v.pitch + dPitch));
  };
  const resetView = () => {
    Object.assign(view.current, { yaw: 0, pitch: 0 });
    view.current.invalidate?.();
  };
  const drag = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (zoomed) return;
    drag.current = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x,
      dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    rotate(dx * 0.25, -dy * 0.2);
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        zoomed ||
        document.querySelector('[role="dialog"]') ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLVideoElement
      )
        return;
      if (e.key === "ArrowLeft") rotate(-6, 0);
      if (e.key === "ArrowRight") rotate(6, 0);
      if (e.key === "ArrowUp") rotate(0, 4);
      if (e.key === "ArrowDown") rotate(0, -4);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomed]);

  const target = {
    title: room.title,
    mediaType,
    id: room.tmdb_id,
    season: room.season ?? undefined,
    episode: room.episode ?? undefined,
  } as const;
  const { sources, pending } = usePlayerSources(target);
  // Older clients could explicitly select the TMDB option on an anime movie.
  const key =
    mediaType === "movie" && show.source === servers.boltTmdb ? servers.bolt : show.source;
  const source =
    pending && key === servers.bolt && mediaType === "tv"
      ? undefined
      : sources.find((s) => s.key === key);
  const src = source?.url;
  useEffect(() => {
    if (!src || show.video || show.mode === "file") return;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = new URL(src).origin;
    document.head.appendChild(link);
    return () => link.remove();
  }, [src, show.video, show.mode]);

  // Fade the controls during a show. Movement, focus or a tap on the room brings them back.
  const [movieMuted, setMovieMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const { enabled: tv } = useTvMode();
  const [idle, setIdle] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setCanFullscreen(!!document.documentElement.requestFullscreen);
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => {});
    };
  }, []);
  const wake = useCallback(() => {
    setIdle(false);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (!fullscreen && !playing) return;
    // A busy renderer can drain the hide timer before the controls even paint.
    // Give the viewer a fresh interval after a stall or keyboard interaction.
    let deadline = performance.now() + 3500;
    const hide = () => {
      if (
        performance.now() - deadline > 500 ||
        (!tv && controls.current?.querySelector(":focus-visible"))
      ) {
        deadline = performance.now() + 3500;
        idleTimer.current = setTimeout(hide, 3500);
        return;
      }
      setIdle(true);
    };
    idleTimer.current = setTimeout(hide, 3500);
  }, [fullscreen, playing, tv]);
  useEffect(() => {
    if (fullscreen || playing) wake();
    else {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      setIdle(false);
    }
  }, [fullscreen, playing, wake]);
  useEffect(
    () => () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    },
    [],
  );
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void document.documentElement
        .requestFullscreen()
        .catch(() => toast("Full screen isn't available here."));
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      toast(`Code ${room.code} copied — share it with friends`);
    } catch {
      toast(`Room code ${room.code}`);
    }
  };

  const projection = useRef<HTMLDivElement>(null);
  usePlayerTime(
    { ...target, posterPath: details?.posterPath, releaseDate: details?.releaseDate },
    () => {
      if (!playing) return false;
      const video = projection.current?.querySelector("video");
      if (video)
        return (
          !video.paused && !video.ended && !video.seeking && video.readyState >= 3 && show.playing
        );
      return !!projection.current?.querySelector("iframe") && (manual || show.playing);
    },
  );

  const screen = (
    <div
      ref={projection}
      className="relative isolate h-full w-full overflow-hidden bg-black [container-type:inline-size]"
    >
      {nativeUrl && canLoad && (
        <RoomVideo
          key={nativeUrl}
          url={nativeUrl}
          onStream={show.mode === "file" ? shareFile : undefined}
          show={show}
          active={playing}
          host={isHost}
          muted={!isHost && movieMuted}
          offset={offset}
          onSample={sample}
        />
      )}
      {playing && show.mode === "file" && !isHost && (
        <FileReceiver
          stream={incoming}
          muted={movieMuted}
          show={show}
          offset={offset}
          reconnect={() => {
            const host = members.find((member) => member.host);
            if (host) voiceRef.current?.reconnect(host.vid);
          }}
        />
      )}
      {playing &&
        manual &&
        (source ? (
          <StreamFrame
            key={show.startAt}
            source={source}
            title={room.title}
            onError={() =>
              toast.error(
                isHost
                  ? "Playback failed. Choose a different server in Source."
                  : "Playback failed. Ask the host to switch servers.",
                { id: "theatre-server-error" },
              )
            }
            className="h-full w-full border-0"
          />
        ) : (
          <div role="status" className="grid h-full place-items-center">
            {pending
              ? "Loading server…"
              : "Server unavailable. The host can choose another source."}
          </div>
        ))}
      {playing && manual && show.cueAt > 0 && <PlayCue at={show.cueAt} offset={offset} />}
      {!playing && (
        <div
          className="flex h-full w-full flex-col items-center justify-end bg-cover bg-center pb-[4%] text-center"
          style={
            backdrop
              ? {
                  backgroundImage: `linear-gradient(to top, #030306 0%, rgb(0 0 0 / 82%) 27%, transparent 70%), url(${backdrop})`,
                }
              : undefined
          }
        >
          {started && remaining > 0 && canLoad ? (
            <div
              role="timer"
              className="absolute inset-0 grid place-content-center bg-black/60 text-center"
            >
              <p className="text-[3cqw] font-semibold tracking-[.2em] text-white">STARTING IN</p>
              <span className="font-display text-[18cqw] font-bold leading-none tabular-nums">
                {remaining}
              </span>
            </div>
          ) : (
            <>
              <p className="text-[1.9cqw] font-semibold uppercase tracking-[0.28em] text-primary">
                {show.mode === "file" ? "Host video" : show.video ? "Synced video" : "Now showing"}
              </p>
              <p className="mt-[1%] line-clamp-2 px-[6%] text-[4.8cqw] font-bold leading-tight">
                {room.title}
              </p>
              <p className="mt-[1%] max-w-[95%] truncate text-[2.6cqw] text-zinc-200">
                {!canLoad && show.video
                  ? `Video from ${new URL(show.video).hostname}`
                  : isHost
                    ? hasGuests
                      ? `${readyCount} of ${guests.length} ready`
                      : "Ready when you are"
                    : !synced
                      ? "Waiting for the host to join"
                      : readyUp
                        ? "Ready · Waiting for the host"
                        : "Get ready to watch together"}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );

  const [roster, setRoster] = useState(false);
  useEffect(() => {
    if (!roster) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRoster(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [roster]);
  const hudHidden = playing && idle && !roster && !choosing && online;
  let hint = zoomed
    ? "Zoomed in"
    : tv
      ? "Use the arrow keys to move between controls"
      : "Drag or use arrow keys to look around";
  if (!online) hint = "Connecting to theatre…";
  else if (!canLoad && show.video) hint = "Only join a video from a source you trust.";
  else if (started && !playing) hint = "Opening on each device…";
  else if (playing)
    hint =
      show.mode === "file" && !isHost && !incoming
        ? "Connecting to the host…"
        : !manual
          ? isHost
            ? "Your playback controls the room"
            : "Following the host"
          : (source?.name ?? "Playback") + " · Play and seek on your device";
  else if (hasGuests || !isHost)
    hint = !manual
      ? "The host controls play, pause and seeking"
      : isHost
        ? "Countdown only · Choose Source for synced playback"
        : "Countdown only · Each device controls playback";
  return (
    <div
      onPointerMove={wake}
      onPointerDown={wake}
      onKeyDownCapture={(event) => {
        if (tv && hudHidden) {
          event.preventDefault();
          wake();
        }
      }}
      onKeyDown={wake}
      onFocus={wake}
      className="fixed inset-0 select-none overflow-hidden bg-[hsl(0_0%_2%)] transition-opacity duration-700"
      style={{ opacity: ready ? 1 : 0, cursor: hudHidden ? "none" : undefined }}
    >
      <div
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <SafeTheatreScene
          backdrop={backdrop}
          dark={started && canLoad}
          zoomed={zoomed}
          viewRef={view}
          screen={screen}
        />
      </div>

      <div
        ref={controls}
        className={`absolute inset-0 z-10 pointer-events-none transition-opacity duration-500 ${hudHidden ? "opacity-0 [&_*]:pointer-events-none!" : "opacity-100"}`}
      >
        {/* HUD */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 md:p-4">
          <Link
            to="/"
            className="pointer-events-auto inline-flex items-center gap-1 rounded-full glass px-3 py-2 text-sm text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Leave
          </Link>
          <button
            onClick={copyCode}
            className="pointer-events-auto inline-flex items-center gap-2 rounded-full glass px-4 py-2 font-mono text-sm tracking-widest text-foreground"
          >
            {room.code} <Copy className="h-4 w-4" />
          </button>
          <div className="pointer-events-auto relative">
            <button
              type="button"
              aria-expanded={roster}
              aria-label={`${members.length} in theatre`}
              onClick={() => setRoster((v) => !v)}
              className="glass flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium"
            >
              <span
                className={`size-2 rounded-full ${online ? "bg-primary" : "animate-pulse bg-amber-400"}`}
              />
              <Users className="size-4" /> {members.length}{" "}
              <span className="hidden sm:inline">in theatre</span>
            </button>
            {roster && (
              <div className="absolute right-0 top-full mt-2 max-h-[45dvh] w-56 space-y-3 overflow-y-auto rounded-2xl border border-white/10 bg-zinc-950/95 p-4 text-sm">
                {members.map((m) => (
                  <div key={m.vid} className="flex items-center gap-2">
                    {m.mic ? (
                      <Mic aria-label="Mic on" className="size-4 text-primary" />
                    ) : (
                      <MicOff aria-label="Muted" className="size-4 text-zinc-500" />
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {m.vid === voiceIdRef.current ? "You" : m.name}
                    </span>
                    {!m.host && !started && m.ready && (
                      <span className="text-xs text-primary">Ready</span>
                    )}
                    {m.host && <span className="text-xs text-primary">Host</span>}
                    {m.vid !== voiceIdRef.current &&
                      (connected.includes(m.vid) ? (
                        <span className="text-xs text-zinc-400">Connected</span>
                      ) : (
                        <button
                          type="button"
                          className="py-1 text-xs font-bold text-primary"
                          onClick={() => voiceRef.current?.reconnect(m.vid)}
                        >
                          Reconnect
                        </button>
                      ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="theatre-controls pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-4">
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <HudButton
              onClick={toggleMic}
              active={mic}
              disabled={micPending}
              label={mic ? "Mute mic" : "Unmute mic"}
            >
              {mic ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
            </HudButton>
            <HudButton
              onClick={toggleSpeaker}
              active={speaker}
              label={speaker ? "Mute friends" : "Hear friends"}
            >
              {speaker ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            </HudButton>
            <HudButton
              onClick={() => {
                resetView();
                setZoomed((z) => !z);
              }}
              active={zoomed}
              label={zoomed ? "Exit zoom" : "Zoom to screen"}
            >
              {zoomed ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
            </HudButton>
            <HudButton
              onClick={() => {
                setZoomed(false);
                resetView();
              }}
              label="Face the screen"
            >
              <RotateCcw className="h-5 w-5" />
            </HudButton>
            {isHost && (!started || manual) && (
              <RoomSource
                open={choosing}
                onOpenChange={setChoosing}
                show={show}
                choose={chooseSource}
                selectFile={selectFile}
                sources={sources}
              />
            )}
            {canFullscreen && (
              <HudButton
                onClick={toggleFullscreen}
                active={fullscreen}
                label={fullscreen ? "Exit full screen" : "Full screen"}
              >
                {fullscreen ? <Shrink className="h-5 w-5" /> : <Expand className="h-5 w-5" />}
              </HudButton>
            )}
            {!isHost && playing && (show.video || show.mode === "file") && (
              <button
                type="button"
                onClick={() => setMovieMuted((v) => !v)}
                className="rounded-full glass px-4 py-3 text-sm font-medium"
              >
                {movieMuted ? "Unmute movie" : "Mute movie"}
              </button>
            )}
            {!isHost && (!started || !canLoad) && (
              <div className="flex basis-full justify-center sm:basis-auto">
                <button
                  disabled={!online || !synced}
                  onClick={() => markReady(!readyUp || !canLoad)}
                  className="rounded-full bg-primary px-5 py-3 text-sm font-bold text-black disabled:opacity-60"
                >
                  {!canLoad ? "Join video" : readyUp ? "Ready ✓" : "Ready up"}
                </button>
              </div>
            )}
            {isHost && (
              <div className="flex basis-full items-center justify-center gap-2 sm:basis-auto">
                {playing && manual && hasGuests && (
                  <button
                    type="button"
                    title="Count down together without reloading the players"
                    disabled={!online}
                    onClick={() =>
                      publish({ ...show, at: nextRevision(), cueAt: Date.now() + 3000 })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full glass px-4 py-3 text-sm font-semibold"
                  >
                    <Timer className="size-4" /> Count in
                  </button>
                )}
                <button
                  data-tv-initial
                  disabled={!started && !online}
                  onClick={toggleShow}
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-bold text-black transition-colors hover:bg-white disabled:opacity-60"
                >
                  {started ? (
                    <>
                      <Lightbulb className="size-4" /> End show
                    </>
                  ) : (
                    <>
                      <Play className="size-4 fill-current" />{" "}
                      {!started && hasGuests && manual && !selectedManual
                        ? "Choose source"
                        : "Start show"}
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
          <p className="text-center text-xs text-zinc-300" role="status">
            {playing && !manual && !hudHidden && <RoomTime show={show} offset={offset} />}
            {hint}
          </p>
        </div>
      </div>
    </div>
  );
}

// Only this tiny label ticks, and only while the controls are visible.
function RoomTime({ show, offset }: { show: Show; offset: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (!show.playing) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [show.playing]);
  const time = Math.floor(positionAt(show, now + offset));
  const hours = Math.floor(time / 3600);
  const minutes = Math.floor(time / 60) % 60;
  const seconds = String(time % 60).padStart(2, "0");
  return (
    <span aria-hidden className="font-mono text-white tabular-nums">
      {hours ? hours + ":" + String(minutes).padStart(2, "0") : minutes}:{seconds} ·{" "}
    </span>
  );
}

// Embedded players share a cue after buffering.
function PlayCue({ at, offset }: { at: number; offset: number }) {
  const [label, setLabel] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const left = at - Date.now() - offset;
      if (left < -1100 || left > 5000) return setLabel("");
      const seconds = Math.ceil(left / 1000);
      setLabel(left > 0 ? `Press play in ${seconds}` : "Play now");
      timer = setTimeout(tick, left > 0 ? left - (seconds - 1) * 1000 : left + 1101);
    };
    tick();
    return () => clearTimeout(timer);
  }, [at, offset]);
  return label ? (
    <div
      role="timer"
      className="pointer-events-none absolute inset-x-0 top-[8%] flex justify-center"
    >
      <span className="rounded-full bg-black/90 px-[4cqw] py-[1cqw] text-[4cqw] font-semibold tabular-nums text-white">
        {label}
      </span>
    </div>
  ) : null;
}

function HudButton({
  onClick,
  active,
  label,
  children,
  disabled,
}: {
  disabled?: boolean;
  onClick: () => void;
  active?: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      disabled={disabled}
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`grid size-11 sm:size-12 place-items-center rounded-full transition-colors ${active ? "bg-primary text-primary-foreground" : "glass text-foreground"}`}
    >
      {children}
    </button>
  );
}

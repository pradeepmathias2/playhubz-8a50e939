import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { type View } from "@/components/theatre/TheatreScene";
import { SafeTheatreScene } from "@/components/theatre/SafeTheatreScene";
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
  Server,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cachedRoom, findRoom, type TheatreRoom } from "@/lib/theatre";
import { captureProjector, openVoiceWindow } from "@/lib/theatre-capture";
import { HostScreen } from "@/components/theatre/HostScreen";
import { VoiceMesh } from "@/lib/theatre-voice";
import { buildEmbedUrls } from "@/lib/embed";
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

interface Show {
  started: boolean;
  presenter: string | null;
  at: number;
}
interface Member {
  id: string;
  vid: string;
  name: string;
  mic: boolean;
  host: boolean;
  show?: Show;
}
const IDLE: Show = { started: false, presenter: null, at: 0 };

function TheatrePage() {
  const { code } = Route.useParams();
  return <RoomLookup key={code} code={code} />;
}

function RoomLookup({ code }: { code: string }) {
  const { user, loading } = useAuth();
  const [room, setRoom] = useState<TheatreRoom | null | undefined>(() => cachedRoom(code));

  useEffect(() => {
    if (!user || cachedRoom(code)) return;
    findRoom(code)
      .then(setRoom)
      .catch(() => setRoom(null));
  }, [code, user]);
  const handleClosed = useCallback(() => {
    setRoom(null);
    toast("The host closed this theatre. Voice and screen sharing have been disconnected.");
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
  const [show, setShow] = useState<Show>(IDLE);
  const [synced, setSynced] = useState(false);
  const started = show.started;
  const [sharingPending, setSharingPending] = useState(false);
  const [micPending, setMicPending] = useState(false);
  const [connected, setConnected] = useState<string[]>([]);
  const [online, setOnline] = useState(false);
  const panel = useRef<Window | null>(null);
  const restoreSpeaker = useRef(true);
  const sharing = !!show.presenter;
  const projecting = isHost && (sharing || sharingPending);
  const [mic, setMic] = useState(false);
  const silent = started || sharingPending || mic;
  const { setTheatrePlaying } = usePlayer();
  useEffect(() => {
    if (!silent) return;
    setTheatrePlaying(true);
    return () => setTheatrePlaying(false);
  }, [silent, setTheatrePlaying]);
  const [ready, setReady] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const hasGuests = members.some((m) => m.id !== room.host_id);
  const [speaker, setSpeaker] = useState(true);
  const [zoomed, setZoomed] = useState(false);
  const [backdrop, setBackdrop] = useState<string | null>(null);
  useEffect(() => {
    getDetails({ data: { id: room.tmdb_id, mediaType: room.media_type === "tv" ? "tv" : "movie" } })
      .then((d) => setBackdrop(backdropUrl(d.backdropPath, "w1280")))
      .catch(() => {});
  }, [room.tmdb_id, room.media_type]);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const voiceRef = useRef<VoiceMesh | null>(null);
  const voiceIdRef = useRef("");
  const [hostStream, setHostStream] = useState<MediaStream | null>(null);
  const sessionIds = useRef(new Set<string>());
  const shareRef = useRef<MediaStream | null>(null);
  const playerBoxRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ mic: false, show: IDLE });
  stateRef.current = { mic, show };

  // Realtime: presence (members), show control, voice signalling.
  useEffect(() => {
    let disposed = false;
    let requestState: ReturnType<typeof setTimeout> | undefined;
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
    const voice = new VoiceMesh(voiceId, channel);
    voiceIdRef.current = voiceId;
    // Newer host states win; an older delayed message never rolls a guest back.
    const applyShow = (s: Show) => {
      if (!s || !Number.isFinite(s.at) || typeof s.started !== "boolean") return;
      if (s.presenter && (typeof s.presenter !== "string" || !s.started)) return;
      if (
        s.presenter &&
        (!s.presenter.startsWith(room.host_id + ":") || !sessionIds.current.has(s.presenter))
      )
        return;
      setSynced(true);
      setShow((cur) =>
        s.at > cur.at || (cur.presenter && !sessionIds.current.has(cur.presenter)) ? s : cur,
      );
    };
    const sendShow = () => {
      void channel.send({
        type: "broadcast",
        event: "show",
        payload: { from: userId, show: stateRef.current.show },
      });
    };
    channelRef.current = channel;
    voiceRef.current = voice;
    voice.onScreen = (from, stream) => {
      if (!disposed && !isHost && from === stateRef.current.show.presenter) setHostStream(stream);
    };
    voice.onConnected = (ids) => {
      if (disposed) return;
      setConnected(ids);
      const presenter = stateRef.current.show.presenter;
      if (!isHost && presenter)
        setHostStream(ids.includes(presenter) ? voice.screenFrom(presenter) : null);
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
        host: isHost,
        show: isHost ? stateRef.current.show : undefined,
      });
      toast("Microphone disconnected.");
    };
    voice.onShareError = () =>
      toast.error("A friend could not receive the movie. Try sharing again.");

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
        sessionIds.current = new Set(list.map((m) => m.vid));
        setMembers(list);
        if (!isHost && !list.some((m) => m.host)) {
          setSynced(false);
          setHostStream(null);
          setShow(IDLE);
        }
        // The host may have several tabs; trust the newest show state, not the first entry.
        const hostMetas = list.filter((m) => m.host);
        const newest = hostMetas
          .map((m) => m.show)
          .filter((x): x is Show => !!x)
          .sort((a, b) => b.at - a.at)[0];
        if (!isHost && newest) applyShow(newest);
        if (isHost) sendShow();
        void voice.syncMembers([...sessionIds.current]);
      })
      .on("broadcast", { event: "show" }, ({ payload }) => {
        if (disposed || isHost || payload?.from !== room.host_id) return; // only the host drives the show
        applyShow(payload.show as Show);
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
            void voice.handleSignal(payload.from, payload.data);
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
          host: isHost,
          show: isHost ? stateRef.current.show : undefined,
        });
        if (!isHost) {
          void channel.send({ type: "broadcast", event: "need-state", payload: { from: userId } });
          // Ask again shortly in case the host was still connecting.
          clearTimeout(requestState);
          requestState = setTimeout(
            () =>
              void channel.send({
                type: "broadcast",
                event: "need-state",
                payload: { from: userId },
              }),
            1500,
          );
        }
      });

    return () => {
      disposed = true;
      clearInterval(roomCheck);
      clearTimeout(requestState);
      voiceRef.current = null;
      shareRef.current?.getTracks().forEach((t) => t.stop());
      shareRef.current = null;
      panel.current?.close();
      panel.current = null;
      voice.destroy();
      setHostStream(null);
      void supabase.removeChannel(channel);
    };
  }, [room.code, room.host_id, userId, userName, isHost, onClosed]);

  useEffect(() => {
    if (!isHost)
      setHostStream(show.presenter ? (voiceRef.current?.screenFrom(show.presenter) ?? null) : null);
  }, [show.presenter, isHost]);

  const retrack = (patch: Partial<{ mic: boolean; show: Show }>) => {
    const s = { ...stateRef.current, ...patch };
    void channelRef.current?.track({
      vid: voiceIdRef.current,
      name: userName,
      mic: s.mic,
      host: isHost,
      show: isHost ? s.show : undefined,
    });
  };

  const publish = (next: Show) => {
    if (!isHost) return;
    stateRef.current.show = next;
    setShow(next);
    void channelRef.current?.send({
      type: "broadcast",
      event: "show",
      payload: { from: userId, show: next },
    });
    retrack({ show: next });
  };
  const listen = (on: boolean) => {
    voiceRef.current?.setSpeaker(on);
    setSpeaker(on);
  };
  const stopShare = () => {
    const stream = shareRef.current;
    if (!stream) return;
    shareRef.current = null;
    voiceRef.current?.setScreen(null);
    stream.getTracks().forEach((t) => t.stop());
    voiceRef.current?.setOutput(document);
    panel.current?.close();
    panel.current = null;
    listen(restoreSpeaker.current);
  };
  const startShare = async () => {
    const element = playerBoxRef.current;
    const voice = voiceRef.current;
    if (!isHost || !voice || !element || sharingPending || shareRef.current) return;
    setSharingPending(true);
    try {
      const stream = await captureProjector(element);
      if (voiceRef.current !== voice || !element.isConnected) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      // Keep incoming voices out of the audio being sent back to guests.
      restoreSpeaker.current = speaker;
      listen(false);
      shareRef.current = stream;
      for (const track of stream.getTracks()) {
        track.addEventListener(
          "ended",
          () => {
            if (shareRef.current !== stream) return;
            stopShare();
            publish({ started: true, presenter: null, at: Date.now() });
            toast("Sharing ended. Share the movie again to bring friends back in.");
          },
          { once: true },
        );
      }
      voice.setScreen(stream);
      publish({ started: true, presenter: voiceIdRef.current, at: Date.now() });
    } catch (error) {
      if (voiceRef.current !== voice) return;
      toast(
        error instanceof DOMException
          ? "Sharing cancelled. Choose this tab with tab audio to watch together."
          : error instanceof Error
            ? error.message
            : "Could not share the movie.",
      );
    } finally {
      if (voiceRef.current === voice) setSharingPending(false);
    }
  };
  const toggleShow = () => {
    if (started) {
      stopShare();
      publish({ ...IDLE, at: Date.now() });
    } else if (hasGuests) {
      void startShare();
    } else {
      publish({ started: true, presenter: null, at: Date.now() });
    }
  };
  // Host re-sends the show state so everyone converges, even after a dropped message.
  useEffect(() => {
    if (!isHost) return;
    const t = setInterval(() => {
      const s = stateRef.current.show;
      void channelRef.current?.send({
        type: "broadcast",
        event: "show",
        payload: { from: userId, show: s },
      });
    }, 3000);
    return () => clearInterval(t);
  }, [isHost, userId]);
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

  const toggleSpeaker = () => {
    if (!speaker && isHost && sharing && !panel.current) {
      const win = openVoiceWindow();
      if (!win) return toast("Allow the friends audio window to hear voices without echo.");
      panel.current = win;
      voiceRef.current?.setOutput(win.document);
      win.addEventListener(
        "pagehide",
        () => {
          if (panel.current !== win) return;
          panel.current = null;
          listen(false);
          voiceRef.current?.setOutput(document);
        },
        { once: true },
      );
    }
    if (sharing && isHost) restoreSpeaker.current = !speaker;
    listen(!speaker);
  };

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
    if (zoomed || projecting) return;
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
      if (projecting || zoomed || e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowLeft") rotate(-6, 0);
      if (e.key === "ArrowRight") rotate(6, 0);
      if (e.key === "ArrowUp") rotate(0, 4);
      if (e.key === "ArrowDown") rotate(0, -4);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [projecting, zoomed]);

  const [sourceIndex, setSourceIndex] = useState(0);
  const embedUrls = buildEmbedUrls({
    mediaType: room.media_type === "tv" ? "tv" : "movie",
    id: room.tmdb_id,
    season: room.season ?? undefined,
    episode: room.episode ?? undefined,
  });
  const src = embedUrls[sourceIndex] ?? embedUrls[0];
  const playing = started && (isHost || sharing);

  // Real browser full screen; HUD auto-hides after 3s idle while in it.
  const rootRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setCanFullscreen(!!document.documentElement.requestFullscreen);
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const wake = () => {
    setIdle(false);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), 3000);
  };
  useEffect(() => {
    if (fullscreen) wake();
    else setIdle(false);
  }, [fullscreen]);
  useEffect(
    () => () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    },
    [],
  );
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void rootRef.current
        ?.requestFullscreen()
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

  const dark = playing;
  const screen = (
    <div
      ref={playerBoxRef}
      className="relative isolate h-full w-full overflow-hidden bg-black [container-type:inline-size]"
    >
      {playing ? (
        isHost ? (
          <iframe
            src={src}
            title={room.title}
            className="h-full w-full border-0"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            referrerPolicy="origin"
          />
        ) : (
          <HostScreen stream={hostStream} />
        )
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-end bg-cover bg-center pb-[8%] text-center"
          style={
            backdrop
              ? {
                  backgroundImage: `linear-gradient(to top, #030306 0%, rgb(0 0 0 / 60%) 30%, transparent 78%), url(${backdrop})`,
                }
              : undefined
          }
        >
          <p className="text-[clamp(12px,2.4cqw,30px)] font-semibold uppercase tracking-[0.28em] text-primary">
            Now showing
          </p>
          <p className="mt-[1%] line-clamp-2 px-[6%] text-[clamp(24px,6.4cqw,82px)] font-bold leading-tight">
            {room.title}
          </p>
          <p className="mt-[2%] text-[clamp(14px,3cqw,38px)] text-zinc-200">
            {isHost
              ? "Ready when you are"
              : started
                ? "Waiting for the host to share the movie"
                : synced
                  ? "Waiting for the host to start"
                  : "Waiting for the host to join"}
          </p>
        </div>
      )}
    </div>
  );

  const [roster, setRoster] = useState(false);
  const hudHidden = fullscreen && idle && !roster;
  let hint = zoomed ? "Zoomed in" : "Drag or use arrow keys to look around";
  if (!online) hint = "Connecting to theatre…";
  else if (sharingPending) hint = "Choose this theatre tab with tab audio enabled";
  else if (isHost && sharing) {
    hint = speaker
      ? "Sharing movie and tab audio"
      : "Hear friends opens a separate voice window to prevent echo";
  } else if (isHost && hasGuests) hint = "Choose this tab and enable Share tab audio";
  else if (!isHost && started && !sharing) hint = "Waiting for the host to share";
  return (
    <div
      ref={rootRef}
      onPointerMove={wake}
      onPointerDown={wake}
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
          projecting={projecting}
          dark={dark}
          zoomed={zoomed}
          viewRef={view}
          screen={screen}
        />
      </div>

      <div
        className={`transition-opacity duration-500 ${hudHidden ? "pointer-events-none opacity-0" : "opacity-100"}`}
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

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-4">
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <HudButton
              onClick={toggleMic}
              active={mic}
              disabled={micPending}
              label={mic ? "Mute mic" : "Unmute mic"}
            >
              {mic ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
            </HudButton>
            {projecting && !speaker ? (
              <button
                aria-label="Hear friends"
                type="button"
                onClick={toggleSpeaker}
                className="inline-flex h-11 items-center gap-2 rounded-full glass px-4 text-sm font-semibold sm:h-12"
              >
                <VolumeX className="size-5" /> Hear friends
              </button>
            ) : (
              <HudButton
                onClick={toggleSpeaker}
                active={speaker}
                label={speaker ? "Mute friends" : "Hear friends"}
              >
                {speaker ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
              </HudButton>
            )}
            {!projecting && (
              <>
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
              </>
            )}
            {isHost && embedUrls.length > 1 && (
              <HudButton
                onClick={() => setSourceIndex((i) => (i + 1) % embedUrls.length)}
                active={sourceIndex > 0}
                label={sourceIndex > 0 ? "Back to main server" : "Switch to backup server"}
              >
                <Server className="h-5 w-5" />
              </HudButton>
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
            {isHost && (
              <div className="flex basis-full items-center justify-center gap-2 sm:basis-auto">
                {started && !sharing && (
                  <button
                    disabled={sharingPending || !online}
                    onClick={startShare}
                    className="rounded-full glass px-4 py-3 text-sm font-bold"
                  >
                    {sharingPending ? "Connecting…" : "Share movie"}
                  </button>
                )}
                <button
                  disabled={sharingPending || (!started && !online)}
                  onClick={toggleShow}
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-bold text-black transition-colors hover:bg-white disabled:opacity-60"
                >
                  {started ? (
                    <>
                      <Lightbulb className="size-4" /> End show
                    </>
                  ) : (
                    <>
                      <Play className="size-4 fill-current" /> Start show
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
          <p className="text-center text-xs text-zinc-300" role="status">
            {hint}
          </p>
        </div>
      </div>
    </div>
  );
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

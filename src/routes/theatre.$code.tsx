import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowLeft, Copy, Maximize2, Minimize2, Lightbulb, Mic, MicOff, Play, Users, Volume2, VolumeX, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { findRoom, type TheatreRoom } from "@/lib/theatre";
import { VoiceMesh } from "@/lib/theatre-voice";
import { buildEmbedUrls } from "@/lib/embed";

export const Route = createFileRoute("/theatre/$code")({
  ssr: false,
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Virtual Theatre — PlayHub" },
      { name: "description", content: "A 3D virtual cinema room on PlayHub: watch together, look around and talk with friends." },
      { property: "og:title", content: "Virtual Theatre — PlayHub" },
      { property: "og:description", content: "Join my PlayHub theatre and watch together." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TheatrePage,
});

interface Member { id: string; name: string; mic: boolean; host: boolean; started: boolean }

function TheatrePage() {
  const { code } = Route.useParams();
  const { user, loading } = useAuth();
  const [room, setRoom] = useState<TheatreRoom | null | undefined>(undefined);

  useEffect(() => {
    if (!user) return;
    findRoom(code).then(setRoom).catch(() => setRoom(null));
  }, [code, user]);

  if (!loading && !user) {
    return (
      <Centered>
        <p className="text-foreground">Sign in to enter this theatre.</p>
        <Link to="/auth" className="mt-4 rounded-full bg-gradient-primary px-6 py-3 text-sm font-semibold text-primary-foreground">Sign in</Link>
      </Centered>
    );
  }
  if (room === undefined || !user) return <Centered><p className="text-muted-foreground">Opening the doors…</p></Centered>;
  if (room === null) {
    return (
      <Centered>
        <p className="text-foreground">No theatre with code {code}.</p>
        <Link to="/theatre" className="mt-4 text-primary underline">Try another code</Link>
      </Centered>
    );
  }
  return <Theatre room={room} userId={user.id} userName={(user.email ?? "Guest").split("@")[0]} />;
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">{children}</div>;
}

// Room geometry in CSS pixels. The viewer's eye sits at the origin, high in the back rows.
const W = 2600, FRONT = -3300, BACK = 320, CEIL_Y = -900, LOW_Y = 1000, EYE_FLOOR = 300;
const DEPTH = BACK - FRONT, MID_Z = (FRONT + BACK) / 2;
const SCREEN_W = 1900, SCREEN_H = 800, SCREEN_Y = -60, SCREEN_Z = FRONT + 4;
const STAGE_Z = FRONT + 420; // edge of the stage in front of the screen
const ROWS = 13, SEATS = 16, ROW_GAP = 190, SEAT_GAP = 150, ROW0_Z = STAGE_Z + 380;
const rowZ = (r: number) => ROW0_Z + r * ROW_GAP;
const rowY = (r: number) => LOW_Y - 30 - r * 42; // stadium floor height of row r
const NEAR_3D_FROM = ROWS - 4; // only the rows right around the viewer are real 3D boxes

function Theatre({ room, userId, userName }: { room: TheatreRoom; userId: string; userName: string }) {
  const isHost = room.host_id === userId;
  const [started, setStarted] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [mic, setMic] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const [persp, setPersp] = useState(800);
  const [zoomed, setZoomed] = useState(false);
  const [vp, setVp] = useState({ w: 1280, h: 800 });
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const voiceRef = useRef<VoiceMesh | null>(null);
  const stateRef = useRef({ mic: false, started: false });
  stateRef.current = { mic, started };

  // Realtime: presence (members), show control, voice signalling.
  useEffect(() => {
    const channel = supabase.channel(`theatre-${room.code}`, {
      config: { presence: { key: userId }, broadcast: { self: false } },
    });
    const voice = new VoiceMesh(userId, channel);
    channelRef.current = channel;
    voiceRef.current = voice;

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<Omit<Member, "id">>();
        const list: Member[] = Object.entries(state).map(([id, metas]) => ({ id, ...metas[0] }));
        setMembers(list);
        if (list.some((m) => m.host && m.started)) setStarted(true);
        void voice.syncMembers(list.map((m) => m.id));
      })
      .on("broadcast", { event: "show" }, ({ payload }) => setStarted(!!payload.started))
      .on("broadcast", { event: "signal" }, ({ payload }) => {
        if (payload.to === userId) void voice.handleSignal(payload.from, payload.data);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void channel.track({ name: userName, mic: false, host: isHost, started: false });
      });

    return () => {
      voice.destroy();
      void supabase.removeChannel(channel);
    };
  }, [room.code, userId, userName, isHost]);

  const retrack = (patch: Partial<{ mic: boolean; started: boolean }>) => {
    const s = { ...stateRef.current, ...patch };
    void channelRef.current?.track({ name: userName, mic: s.mic, host: isHost, started: s.started });
  };

  const toggleShow = () => {
    const next = !started;
    setStarted(next);
    void channelRef.current?.send({ type: "broadcast", event: "show", payload: { started: next } });
    retrack({ started: next });
  };

  const toggleMic = async () => {
    try {
      const next = await voiceRef.current!.setMic(!mic);
      setMic(next);
      retrack({ mic: next });
    } catch {
      toast("Microphone access was blocked. Allow it in your browser settings.");
    }
  };

  const toggleSpeaker = () => {
    voiceRef.current?.setSpeaker(!speaker);
    setSpeaker(!speaker);
  };

  // Look around: transforms are written straight to the DOM (no React re-render per frame).
  const look = useRef({ yaw: 0, pitch: -10 });
  const sceneRef = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const geo = useRef({ persp: 800, zoomed: false, vp: { w: 1280, h: 800 } });
  geo.current = { persp, zoomed, vp };

  const applyView = (animate: boolean) => {
    const el = sceneRef.current;
    if (!el) return;
    const { persp: p, zoomed: z, vp: v } = geo.current;
    const fitDist = Math.max((SCREEN_W * p) / (v.w * 0.96), (SCREEN_H * p) / ((v.h - 150) * 0.98));
    const dz = z ? Math.max(0, -SCREEN_Z - fitDist) : 0;
    const dy = z ? -SCREEN_Y : 0;
    const { yaw, pitch } = z ? { yaw: 0, pitch: 0 } : look.current;
    el.style.transition = animate ? "transform 700ms cubic-bezier(.2,.8,.2,1)" : "none";
    el.style.transform = `translateZ(${p}px) translate3d(0,${dy}px,${dz}px) rotateX(${pitch}deg) rotateY(${yaw}deg)`;
  };
  const schedule = () => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => { raf.current = 0; applyView(false); });
  };
  const turn = (dYaw: number, dPitch: number) => {
    if (geo.current.zoomed) return;
    const l = look.current;
    l.yaw += dYaw;
    l.pitch = Math.max(-40, Math.min(40, l.pitch + dPitch));
    schedule();
  };
  const faceScreen = () => { look.current = { yaw: 0, pitch: -10 }; setZoomed(false); applyView(true); };

  useEffect(() => { applyView(true); }, [persp, zoomed, vp]); // eslint-disable-line react-hooks/exhaustive-deps

  const drag = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (zoomed) return;
    drag.current = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    turn(dx * 0.3, -dy * 0.22);
  };
  const onPointerUp = () => { drag.current = null; };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") turn(-6, 0);
      if (e.key === "ArrowRight") turn(6, 0);
      if (e.key === "ArrowUp") turn(0, 4);
      if (e.key === "ArrowDown") turn(0, -4);
    };
    const onResize = () => { setPersp(Math.max(500, Math.min(window.innerWidth, 1000) * 0.85)); setVp({ w: window.innerWidth, h: window.innerHeight }); };
    onResize();
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("resize", onResize); cancelAnimationFrame(raf.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const src = buildEmbedUrls({
    mediaType: room.media_type === "tv" ? "tv" : "movie",
    id: room.tmdb_id,
    season: room.season ?? undefined,
    episode: room.episode ?? undefined,
  })[0];

  const copyCode = () => {
    void navigator.clipboard?.writeText(room.code);
    toast(`Code ${room.code} copied — share it with friends`);
  };

  const dark = started;
  // Friends sit next to you in your own (3D) row.
  const myRow = ROWS - 2;
  const seatOf = (idx: number) => Math.round(SEATS / 2 - 1 + (idx % 2 ? -(idx + 1) / 2 : idx / 2));

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-[hsl(0_0%_2%)]">
      <div
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        style={{ perspective: `${persp}px` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div ref={sceneRef} className="absolute left-1/2 top-1/2 h-0 w-0" style={{ transformStyle: "preserve-3d", willChange: "transform" }}>
          <Room dark={dark} />
          {/* Screen with black masking border */}
          <div
            className="absolute"
            style={{
              width: SCREEN_W, height: SCREEN_H, left: -SCREEN_W / 2, top: -SCREEN_H / 2,
              transform: `translate3d(0,${SCREEN_Y}px,${SCREEN_Z}px)`,
              boxShadow: dark ? "0 0 0 26px hsl(0 0% 2%), 0 0 220px 60px hsl(210 60% 60% / .22)" : "0 0 0 26px hsl(0 0% 4%)",
              background: "hsl(0 0% 6%)",
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {started ? (
              <iframe src={src} title={room.title} className="h-full w-full border-0" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="origin" />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-[hsl(0_0%_8%)] text-center">
                <p className="text-3xl uppercase tracking-[0.4em] text-muted-foreground">Now showing</p>
                <p className="mt-4 px-10 text-7xl font-bold text-foreground">{room.title}</p>
                <p className="mt-6 text-3xl text-muted-foreground">{isHost ? "Press Start Show when everyone is seated" : "Waiting for the host to start the show…"}</p>
              </div>
            )}
          </div>
          <Seating dark={dark} hidden={zoomed} />
          {/* Friends' name tags above their seats in your row */}
          {!zoomed && members.map((m, i) => (
            <div key={m.id}
              className={`absolute whitespace-nowrap rounded-full px-1.5 py-px text-[9px] font-medium leading-tight transition-opacity duration-700 ${m.mic ? "bg-primary text-primary-foreground" : "bg-[hsl(0_0%_10%/.7)] text-foreground"}`}
              style={{ transform: `translate3d(calc(${(seatOf(i) - (SEATS - 1) / 2) * SEAT_GAP}px - 50%),${rowY(myRow) - 150}px,${rowZ(myRow)}px)`, opacity: dark && !m.mic ? 0.35 : 0.85 }}>
              {m.name}
            </div>
          ))}
        </div>
      </div>

      {/* HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 md:p-4">
        <Link to="/" className="pointer-events-auto inline-flex items-center gap-1 rounded-full glass px-3 py-2 text-sm text-foreground">
          <ArrowLeft className="h-4 w-4" /> Leave
        </Link>
        <button onClick={copyCode} className="pointer-events-auto inline-flex items-center gap-2 rounded-full glass px-4 py-2 font-mono text-sm tracking-widest text-foreground">
          {room.code} <Copy className="h-4 w-4" />
        </button>
        <div className="pointer-events-auto rounded-2xl glass px-3 py-2 text-xs text-foreground">
          <div className="mb-1 flex items-center gap-1 font-semibold"><Users className="h-3.5 w-3.5" /> {members.length} in theatre</div>
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-1 text-muted-foreground">
              {m.mic ? <Mic className="h-3 w-3 text-primary" /> : <MicOff className="h-3 w-3" />}
              <span className="max-w-[90px] truncate">{m.name}{m.host ? " ★" : ""}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-center gap-2 p-4">
        <HudButton onClick={toggleMic} active={mic} label={mic ? "Mute mic" : "Unmute mic"}>
          {mic ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
        </HudButton>
        <HudButton onClick={toggleSpeaker} active={speaker} label={speaker ? "Mute friends" : "Hear friends"}>
          {speaker ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
        </HudButton>
        <HudButton onClick={() => setZoomed((z) => !z)} active={zoomed} label={zoomed ? "Exit zoom" : "Zoom to screen"}>
          {zoomed ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
        </HudButton>
        <HudButton onClick={faceScreen} label="Face the screen">
          <RotateCcw className="h-5 w-5" />
        </HudButton>
        {isHost && (
          <button onClick={toggleShow} className="inline-flex items-center gap-2 rounded-full bg-gradient-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-glow">
            {started ? <><Lightbulb className="h-4 w-4" /> Lights on</> : <><Play className="h-4 w-4 fill-current" /> Start show</>}
          </button>
        )}
        <p className="w-full text-center text-xs text-muted-foreground">{zoomed ? "Zoomed in — press the zoom button again to look around" : "Drag or use arrow keys to look around"}</p>
      </div>
    </div>
  );
}

const DIM = "transition-[background-color,box-shadow,opacity] duration-[2500ms]";

function Plane({ w, h, t, bg, dark, dim = 0.8, children }: { w: number; h: number; t: string; bg: string; dark: boolean; dim?: number; children?: ReactNode }) {
  return (
    <div className="absolute overflow-hidden" style={{ width: w, height: h, left: -w / 2, top: -h / 2, transform: t, background: bg, backfaceVisibility: "hidden" }}>
      {children}
      <div className={`pointer-events-none absolute inset-0 bg-[hsl(0_0%_0%)] ${DIM}`} style={{ opacity: dark ? dim : 0 }} />
    </div>
  );
}

// Grey acoustic tiles like a real auditorium wall.
const TILES = "linear-gradient(hsl(0 0% 30%) 2px,transparent 2px) 0 0/160px 110px,linear-gradient(90deg,hsl(0 0% 30%) 2px,transparent 2px) 0 0/160px 110px,linear-gradient(180deg,hsl(0 0% 44%),hsl(0 0% 36%))";

function Room({ dark }: { dark: boolean }) {
  const wallH = LOW_Y - CEIL_Y;
  const wallMidY = (LOW_Y + CEIL_Y) / 2;
  return (
    <>
      {/* Ceiling: dark panels with downlights */}
      <Plane w={W} h={DEPTH} t={`translate3d(0,${CEIL_Y}px,${MID_Z}px) rotateX(-90deg)`} dark={dark} dim={0.6}
        bg="linear-gradient(hsl(0 0% 20%) 2px,transparent 2px) 0 0/220px 220px,linear-gradient(90deg,hsl(0 0% 20%) 2px,transparent 2px) 0 0/220px 220px,hsl(0 0% 11%)">
        {Array.from({ length: 24 }, (_, i) => (
          <div key={i} className={`absolute h-4 w-4 rounded-full ${DIM}`}
            style={{ left: `${12 + (i % 4) * 25}%`, top: `${6 + Math.floor(i / 4) * 16}%`, background: dark ? "hsl(40 30% 30%)" : "hsl(45 100% 96%)", boxShadow: dark ? "none" : "0 0 30px 10px hsl(45 100% 85% / .5)" }} />
        ))}
      </Plane>
      {/* Side walls: tiles, speakers, lower dado band */}
      {[-1, 1].map((side) => (
        <Plane key={side} w={DEPTH} h={wallH} t={`translate3d(${(side * W) / 2}px,${wallMidY}px,${MID_Z}px) rotateY(${-side * 90}deg)`} dark={dark} bg={TILES} dim={0.85}>
          {[0.25, 0.45, 0.65, 0.85].map((f) => (
            <div key={f} className="absolute h-24 w-16 rounded-sm border-4 border-[hsl(0_0%_8%)] bg-[hsl(0_0%_15%)]" style={{ left: `${side < 0 ? f * 100 : 100 - f * 100}%`, top: "30%" }} />
          ))}
          <div className="absolute inset-x-0 bottom-0 h-[34%] bg-[hsl(0_0%_33%)]" style={{ boxShadow: "0 -3px 0 hsl(0 0% 50%)" }} />
          {side < 0 && (
            <>
              <div className="absolute h-[22%] w-[3.5%] border-4 border-[hsl(0_0%_20%)] bg-[hsl(0_0%_26%)]" style={{ left: "16%", bottom: "8%" }} />
              <div className={`absolute h-6 w-10 rounded-sm ${DIM}`} style={{ left: "17%", bottom: "32%", background: "hsl(140 80% 45%)", boxShadow: "0 0 30px 8px hsl(140 80% 45% / .5)" }} />
            </>
          )}
        </Plane>
      ))}
      {/* Back wall */}
      <Plane w={W} h={wallH} t={`translate3d(0,${wallMidY}px,${BACK}px) rotateY(180deg)`} dark={dark} bg={TILES}>
        <div className="absolute left-1/2 top-[22%] h-24 w-40 -translate-x-1/2 rounded border-4 border-[hsl(0_0%_15%)]"
          style={{ background: dark ? "hsl(200 80% 85%)" : "hsl(0 0% 8%)", boxShadow: dark ? "0 0 120px 40px hsl(200 90% 80% / .5)" : "none" }} />
      </Plane>
      {/* Front wall */}
      <Plane w={W} h={wallH} t={`translate3d(0,${wallMidY}px,${FRONT}px)`} dark={dark} bg={TILES} dim={0.9} />
      {/* Stage: top, front face, steps */}
      <Plane w={W} h={STAGE_Z - FRONT} t={`translate3d(0,${LOW_Y - 140}px,${(FRONT + STAGE_Z) / 2}px) rotateX(90deg)`} dark={dark} bg="hsl(0 0% 40%)" />
      <Plane w={W} h={140} t={`translate3d(0,${LOW_Y - 70}px,${STAGE_Z}px)`} dark={dark} bg="linear-gradient(hsl(0 0% 52%) 4px,hsl(0 0% 34%) 4px)">
        <div className="absolute left-1/2 top-[40%] h-6 w-60 -translate-x-1/2" style={{ background: "repeating-linear-gradient(90deg,hsl(0 0% 12%) 0 5px,hsl(0 0% 30%) 5px 10px)" }} />
      </Plane>
      {/* Lower front floor */}
      <Plane w={W} h={ROW0_Z - STAGE_Z + 100} t={`translate3d(0,${LOW_Y}px,${(STAGE_Z + ROW0_Z) / 2}px) rotateX(90deg)`} dark={dark} bg="hsl(0 0% 30%)" />
    </>
  );
}

function Seating({ dark, hidden }: { dark: boolean; hidden: boolean }) {
  return (
    <div className="absolute transition-opacity duration-500" style={{ transformStyle: "preserve-3d", opacity: hidden ? 0 : 1 }}>
      {Array.from({ length: ROWS }, (_, r) => (
        <div key={r} className="absolute" style={{ transformStyle: "preserve-3d" }}>
          {/* stadium step: tread + riser */}
          <Plane w={W} h={ROW_GAP} t={`translate3d(0,${rowY(r)}px,${rowZ(r) + 10}px) rotateX(90deg)`} dark={dark} bg="hsl(0 0% 24%)" dim={0.85} />
          <Plane w={W} h={42} t={`translate3d(0,${rowY(r) + 21}px,${rowZ(r) - ROW_GAP / 2 + 10}px)`} dark={dark} bg="hsl(0 0% 34%)" dim={0.85} />
          {r < NEAR_3D_FROM ? <FlatRow r={r} dark={dark} /> : Array.from({ length: SEATS }, (_, i) => (
            <Seat3D key={i} x={(i - (SEATS - 1) / 2) * SEAT_GAP} y={rowY(r)} z={rowZ(r)} dark={dark} />
          ))}
        </div>
      ))}
    </div>
  );
}

// Distant rows: a single flat strip of seat backs, cheap to render, reads as real from afar.
function FlatRow({ r, dark }: { r: number; dark: boolean }) {
  return (
    <div className="absolute flex justify-center"
      style={{ width: SEATS * SEAT_GAP, left: -(SEATS * SEAT_GAP) / 2, top: -120, height: 120, transform: `translate3d(0,${rowY(r)}px,${rowZ(r)}px)`, gap: SEAT_GAP - 128 }}>
      {Array.from({ length: SEATS }, (_, i) => (
        <div key={i} className={`relative h-full w-32 rounded-t-[34px] ${DIM}`}
          style={{ background: dark ? "hsl(0 0% 4%)" : "linear-gradient(hsl(0 0% 20%),hsl(0 0% 10%))", boxShadow: dark ? "inset 0 6px 0 hsl(5 40% 14%)" : "inset 0 8px 0 hsl(5 62% 46%), inset 6px 0 0 hsl(5 55% 38%), inset -6px 0 0 hsl(5 55% 38%), 0 8px 10px hsl(0 0% 0% / .45)" }} />
      ))}
    </div>
  );
}

// Near rows: real 3D seats built from a few solid-colour faces (no filters, so they stay fast).
function Seat3D({ x, y, z, dark }: { x: number; y: number; z: number; dark: boolean }) {
  const red = dark ? ["hsl(5 35% 10%)", "hsl(5 35% 8%)", "hsl(5 35% 12%)"] : ["hsl(5 62% 44%)", "hsl(5 58% 34%)", "hsl(5 64% 52%)"];
  const shell = dark ? ["hsl(0 0% 4%)", "hsl(0 0% 3%)"] : ["hsl(0 0% 16%)", "hsl(0 0% 11%)"];
  const f = (w: number, h: number, t: string, bg: string, round = "") => (
    <div className={`absolute ${DIM} ${round}`} style={{ width: w, height: h, left: -w / 2, top: -h / 2, transform: t, background: bg }} />
  );
  return (
    <div className="absolute" style={{ transformStyle: "preserve-3d", transform: `translate3d(${x}px,${y}px,${z}px)` }}>
      {/* backrest: red front facing the screen, dark shell facing you, sides and top */}
      <div className="absolute" style={{ transformStyle: "preserve-3d", transform: "translate3d(0,-120px,30px) rotateX(-9deg)" }}>
        {f(126, 120, "translateZ(-8px) rotateY(180deg)", red[0], "rounded-t-[30px]")}
        {f(132, 124, "translateZ(8px)", `linear-gradient(${shell[0]},${shell[1]})`, "rounded-t-[30px]")}
        {f(16, 110, "translateX(-64px) rotateY(-90deg)", red[1])}
        {f(16, 110, "translateX(64px) rotateY(90deg)", red[1])}
        {f(110, 16, "translateY(-60px) rotateX(90deg)", red[2], "rounded-full")}
      </div>
      {/* cushion */}
      {f(124, 80, "translate3d(0,-58px,-15px) rotateX(90deg)", red[2], "rounded-xl")}
      {f(124, 26, "translate3d(0,-45px,-55px) rotateY(180deg)", red[1], "rounded-b-lg")}
      {/* armrest dividers */}
      {f(100, 14, "translate3d(-72px,-78px,-5px) rotateX(90deg)", shell[0], "rounded-full")}
      {f(100, 70, "translate3d(-72px,-43px,-5px) rotateY(90deg)", shell[1])}
    </div>
  );
}

function HudButton({ onClick, active, label, children }: { onClick: () => void; active?: boolean; label: string; children: ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label}
      className={`grid h-12 w-12 place-items-center rounded-full transition-colors ${active ? "bg-primary text-primary-foreground" : "glass text-foreground"}`}>
      {children}
    </button>
  );
}

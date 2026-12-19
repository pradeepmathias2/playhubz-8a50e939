// Real WebGL auditorium (React Three Fiber). The movie screen itself stays a DOM
// element synced by a CSS-3D camera so each device's player is interactive.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
} from "react";
import * as THREE from "three";
import {
  houseLevels,
  nextHouseProgress,
  SAMPLE_WIDTH,
  SAMPLE_HEIGHT,
  screenHalf,
} from "@/lib/theatre-light";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface View {
  yaw: number;
  pitch: number;
  invalidate?: () => void;
}

// World units ≈ metres. Screen faces +z; the viewer sits in a seat in the back row.
const ROOM_W = 26,
  ROOM_H = 13.5,
  FRONT = -15,
  BACK = 10;
const SCREEN_W = 19.8,
  SCREEN_H = (SCREEN_W * 9) / 16,
  SCREEN_Y = 7.1,
  SCREEN_Z = FRONT + 0.9;
const ROWS = 7,
  PER_ROW = 18,
  ROW_GAP = 1.65,
  ROW_RISE = 0.39,
  FIRST_ROW_Z = -3.65;
const seatX = (i: number) =>
  (i - (PER_ROW - 1) / 2) * 1.05 + (i < 4 ? -1.2 : i >= PER_ROW - 4 ? 1.2 : 0);

const EYE = new THREE.Vector3(
  0,
  (ROWS - 1) * ROW_RISE + 1.64,
  FIRST_ROW_Z + (ROWS - 1) * ROW_GAP + 0.15,
);
const SCREEN_PX_W = 1280; // DOM pixels; scaled to SCREEN_W world units
const SCREEN_PX_H = (SCREEN_PX_W * SCREEN_H) / SCREEN_W;
const WALL = "#322e2e",
  LED = "#f1b572";

export function TheatreScene({
  dark,
  backdrop,
  zoomed,
  viewRef,
  screen,
}: {
  dark: boolean;
  backdrop: string | null;
  zoomed: boolean;
  viewRef: MutableRefObject<View>;
  screen: ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null),
    cam = useRef<HTMLDivElement>(null),
    obj = useRef<HTMLDivElement>(null);
  const spill = useRef<HTMLDivElement>(null);
  const filterId = "seat-light-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  // House lights dim separately from the DOM movie and its controls.
  return (
    <div className="absolute inset-0 bg-black">
      <div className="absolute inset-0">
        <Auditorium
          dark={dark}
          backdrop={backdrop}
          zoomed={zoomed}
          viewRef={viewRef}
          outer={outer}
          cam={cam}
          obj={obj}
          spill={spill}
        />
      </div>
      {/* The screen is real DOM laid over the canvas with a matching CSS 3D camera. */}
      <div ref={outer} className="pointer-events-none absolute inset-0 overflow-hidden">
        <div ref={cam} className="absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
          <div
            ref={obj}
            className="pointer-events-auto absolute left-0 top-0 overflow-hidden bg-black"
            style={{
              width: SCREEN_PX_W,
              height: SCREEN_PX_H,
              visibility: "hidden",
              backfaceVisibility: "hidden",
              willChange: "transform",
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="absolute inset-0">{screen}</div>
          </div>
        </div>
      </div>
      {/* For embedded players the browser composites the light directly.
          Only the seats are tinted. No frame access or screen capture. */}
      <svg width="0" height="0" aria-hidden className="absolute">
        <defs>
          <filter
            id={filterId}
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            primitiveUnits="objectBoundingBox"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur stdDeviation="0.09 0.095" edgeMode="duplicate" />
            <feOffset dy="0.46" />
            <feColorMatrix
              type="matrix"
              values="1.48 0 0 0 0.07  0 1.48 0 0 0.07  0 0 1.48 0 0.07  0 0 0 0 1"
            />
            <feBlend mode="multiply" in2="SourceGraphic" />
          </filter>
        </defs>
      </svg>
      <div
        aria-hidden
        ref={spill}
        className="pointer-events-none absolute inset-x-0"
        style={{
          display: "none",
          backdropFilter: dark && !zoomed ? "url(#" + filterId + ")" : "none",
          maskImage: "linear-gradient(transparent 51%, black 60%)",
        }}
      />
    </div>
  );
}

// Presence changes, countdown ticks and the playback clock update the DOM only.
const Auditorium = memo(function Auditorium({
  dark,
  backdrop,
  zoomed,
  viewRef,
  outer,
  cam,
  obj,
  spill,
}: {
  dark: boolean;
  backdrop: string | null;
  zoomed: boolean;
  viewRef: MutableRefObject<View>;
  outer: RefObject<HTMLDivElement | null>;
  cam: RefObject<HTMLDivElement | null>;
  obj: RefObject<HTMLDivElement | null>;
  spill: RefObject<HTMLDivElement | null>;
}) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.35]}
      performance={{ min: 0.6 }}
      camera={{ fov: 60, near: 0.05, far: 80, position: EYE.toArray() }}
      gl={{
        antialias: typeof window !== "undefined" && window.devicePixelRatio < 2,
        powerPreference: "default",
        stencil: false,
      }}
      onCreated={(st) => {
        st.gl.toneMapping = THREE.ACESFilmicToneMapping;
      }}
    >
      <color attach="background" args={["#050609"]} />
      <CameraRig zoomed={zoomed} viewRef={viewRef} />
      <ScreenSpill active={dark} screen={obj} spill={spill} backdrop={backdrop} />
      <Room dark={dark} />
      <ScreenFrame />
      <CssSync outer={outer} cam={cam} obj={obj} spill={spill} />
      <Seats />
    </Canvas>
  );
});

function CameraRig({ zoomed, viewRef }: { zoomed: boolean; viewRef: MutableRefObject<View> }) {
  const { camera, size, invalidate } = useThree();
  const cur = useRef({ yaw: 0, pitch: 0 });
  const fitOnResize = useRef(true);
  useLayoutEffect(() => {
    fitOnResize.current = true;
  }, [size.width, size.height]);
  const pos = useRef(EYE.clone());
  const front = useMemo(() => new THREE.Vector3(0, SCREEN_Y, EYE.z), []);
  useLayoutEffect(() => {
    viewRef.current.invalidate = invalidate;
    invalidate();
  }, [invalidate, viewRef, zoomed, size]);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.25);
    const cam = camera as THREE.PerspectiveCamera;
    const k = 1 - Math.exp(-14 * dt);
    const ty = zoomed ? 0 : viewRef.current.yaw,
      tp = zoomed ? 0 : viewRef.current.pitch;
    cur.current.yaw += (ty - cur.current.yaw) * k;
    cur.current.pitch += (tp - cur.current.pitch) * k;
    // Frame the whole projector on portrait screens and leave room for the controls.
    const aspect = size.width / size.height;
    // The default lens is the original wide auditorium view. Keep zoom opt-in.
    const visibleHeight = zoomed
      ? Math.max(SCREEN_H / 0.98, SCREEN_W / (aspect * 0.99))
      : Math.max(21.4, SCREEN_W / (aspect * 0.88));
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(visibleHeight / (2 * (EYE.z - SCREEN_Z))));
    const target = zoomed ? front : EYE;
    const move = 1 - Math.exp(-8 * dt);
    pos.current.lerp(target, move);
    cam.position.copy(pos.current);
    cam.fov += (fov - cam.fov) * (fitOnResize.current ? 1 : move);
    fitOnResize.current = false;
    cam.updateProjectionMatrix();
    if (
      Math.abs(fov - cam.fov) +
        Math.abs(ty - cur.current.yaw) +
        Math.abs(tp - cur.current.pitch) +
        pos.current.distanceTo(target) >
      0.002
    )
      invalidate();
    // Base aim: centre of the screen, then the user's look-around on top.
    const dx = 0 - pos.current.x,
      dz = pos.current.z - SCREEN_Z;
    const baseYaw = Math.atan2(dx, dz);
    // Leave sight lines to the rows below the screen. Ease back to centre for zoom.
    const aim = THREE.MathUtils.clamp((size.height - 370) / 320, 0, 1);
    const basePitch = Math.atan2((SCREEN_Y - pos.current.y) * (1 - aim * 0.57), Math.hypot(dx, dz));
    cam.rotation.order = "YXZ";
    cam.rotation.set(
      basePitch + THREE.MathUtils.degToRad(cur.current.pitch),
      -baseYaw + THREE.MathUtils.degToRad(-cur.current.yaw),
      0,
    );
  });
  return null;
}

// Broad beams graze the curved headrests. A DOM player is independent of
// WebGL, so only readable video frames ever enter the tiny sampling canvas.
function ScreenSpill({
  spill,
  active,
  screen,
  backdrop,
}: {
  active: boolean;
  spill: RefObject<HTMLDivElement | null>;
  screen: RefObject<HTMLDivElement | null>;
  backdrop: string | null;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const beams = useMemo(
    () =>
      [-1, 1].map((side) => {
        const light = new THREE.SpotLight("#909eaf", 75, 34, 0.57, 0.84, 1.25);
        light.position.set(side * 5.8, SCREEN_Y + 2, SCREEN_Z + 1);
        light.target.position.set(side * 4.9, 2, 3);
        light.target.updateMatrixWorld();
        return light;
      }),
    [],
  );
  useEffect(() => () => beams.forEach((light) => light.dispose()), [beams]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_WIDTH;
    canvas.height = SAMPLE_HEIGHT;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const layer = spill.current;
    const fallback = beams.map(() => new THREE.Color(active ? "#36334a" : "#909eaf"));
    const targets = fallback.map((c) => c.clone());
    const apply = (amount: number) => {
      let changed = false;
      beams.forEach((light, i) => {
        const target = targets[i],
          c = light.color;
        const diff = Math.abs(target.r - c.r) + Math.abs(target.g - c.g) + Math.abs(target.b - c.b);
        if (diff > 0.003) {
          c.lerp(target, diff < 0.012 ? 1 : amount);
          changed = true;
        }
      });
      if (changed) invalidate();
    };
    const sample = (source: HTMLVideoElement | HTMLImageElement, output: THREE.Color[]) => {
      try {
        ctx.drawImage(source, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
        const pixels = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data;
        output[0].setRGB(...screenHalf(pixels, 0));
        output[1].setRGB(...screenHalf(pixels, 1));
        return true;
      } catch {
        // Clear the tainted canvas before trying a different source.
        canvas.width = SAMPLE_WIDTH;
        return false;
      }
    };

    let live = false;
    let compositing = false;
    const composite = (on: boolean) => {
      if (!layer || compositing === on) return;
      compositing = on;
      layer.style.display = on ? "block" : "none";
      // The actual movie modulates this soft highlight in the compositor.
      if (on) {
        targets.forEach((c) => c.setScalar(0.38));
        apply(1);
      }
      invalidate();
    };
    const restoreArtwork = () => {
      live = false;
      targets.forEach((c, i) => c.copy(fallback[i]));
      apply(1);
    };
    restoreArtwork();
    const artwork = new Image();
    if (backdrop) {
      artwork.crossOrigin = "anonymous";
      artwork.onload = () => {
        if (!sample(artwork, fallback)) return;
        // Keep a little neutral projector light for very dark poster art.
        fallback.forEach((c) =>
          c.multiplyScalar(active ? 0.38 : 0.75).addScalar(active ? 0.006 : 0.07),
        );
        if (!live && !compositing) restoreArtwork();
      };
      artwork.src = backdrop;
    }

    let timer: number | undefined;
    if (active && !reduced) {
      let current: HTMLVideoElement | null = null;
      let blocked = false;
      let last = -1;
      let delay = 200;
      let nextTick = performance.now();
      const tick = () => {
        const now = performance.now();
        // Recover after a busy frame or a background tab instead of permanently
        // freezing the lighting. Only spend GPU time when colours change.
        delay = now - nextTick > 160 ? Math.min(1800, delay * 2) : Math.max(200, delay - 100);
        const video = screen.current?.querySelector("video") ?? null;
        if (current !== video) {
          composite(false);
          current = video;
          last = -1;
          blocked = false;
          if (live) restoreArtwork();
        }
        if (!document.hidden && video && !blocked && video.readyState >= 2) {
          if (video.currentTime !== last) {
            last = video.currentTime;
            live = sample(video, targets);
            if (!live) {
              blocked = true;
              restoreArtwork();
            }
          }
          if (live) apply(0.55);
        }
        const embedded = blocked || (!video && !!screen.current?.querySelector("iframe"));
        if (embedded && CSS.supports("backdrop-filter", "url(#light)")) composite(true);
        else if (compositing) {
          composite(false);
          if (!live) restoreArtwork();
        }
        const wait = document.hidden || blocked || !video ? 800 : delay;
        nextTick = performance.now() + wait;
        timer = window.setTimeout(tick, wait);
      };
      tick();
    }
    return () => {
      if (layer) layer.style.display = "none";
      artwork.onload = null;
      window.clearTimeout(timer);
    };
  }, [active, screen, backdrop, invalidate, beams, spill]);
  return (
    <>
      {beams.map((light) => (
        <primitive key={light.uuid} object={light} />
      ))}
    </>
  );
}

// One reversible fade drives the visible fixtures and the lights they cast.
// The exit signs and step markers stay on their own circuit throughout.
function useHouseLighting(dark: boolean, guide: THREE.Texture) {
  const group = useRef<THREE.Group>(null);
  const ambient = useRef<THREE.HemisphereLight>(null);
  const materials = useMemo(
    () => ({
      ceiling: new THREE.MeshBasicMaterial({ color: "#ffe3ba", toneMapped: false }),
      sconce: new THREE.MeshBasicMaterial({ color: "#ffc780", toneMapped: false }),
      baseboard: new THREE.MeshStandardMaterial({
        color: "#2c2021",
        roughness: 0.88,
        emissive: "#ffffff",
        emissiveMap: guide,
        toneMapped: false,
      }),
    }),
    [guide],
  );
  useEffect(() => () => Object.values(materials).forEach((mat) => mat.dispose()), [materials]);

  const invalidate = useThree((s) => s.invalidate);
  const progress = useRef(0);
  const last = useRef(0);
  const reduced = useRef(false);
  useLayoutEffect(() => {
    last.current = performance.now();
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    invalidate();
  }, [dark, invalidate]);
  useFrame(() => {
    if (!group.current || !ambient.current) return;
    const now = performance.now();
    const elapsed = now - last.current;
    last.current = now;
    const p = nextHouseProgress(progress.current, dark, elapsed, reduced.current);
    progress.current = p;
    const { overhead, walls, ambient: fill, guides } = houseLevels(p);
    ambient.current.intensity = 2.2 * fill;
    for (const light of group.current.children) {
      if (light instanceof THREE.PointLight) {
        light.intensity = 11.1 * (light.name === "overhead" ? overhead : walls);
      }
    }
    materials.ceiling.color.set("#ffe3ba").multiplyScalar(overhead);
    materials.sconce.color.set("#ffc780").multiplyScalar(walls);
    materials.baseboard.emissiveIntensity = guides;
    if (p !== (dark ? 1 : 0)) invalidate();
  });
  return { group, ambient, ...materials };
}

function Lights({
  group,
  ambient,
}: {
  group: RefObject<THREE.Group | null>;
  ambient: RefObject<THREE.HemisphereLight | null>;
}) {
  return (
    <>
      <hemisphereLight ref={ambient} args={["#fff2ea", "#aca6ac", 2.2]} />
      <group ref={group}>
        {[-1, 1].flatMap((s) =>
          [-12.5, 0].map((z) => (
            <pointLight
              key={`${s}${z}`}
              position={[s * (ROOM_W / 2 - 1.2), 5.3, z]}
              color={LED}
              distance={12}
              intensity={11.1}
              decay={1.3}
            />
          )),
        )}
        {[-4, 6].map((z) => (
          <pointLight
            key={z}
            name="overhead"
            position={[0, ROOM_H - 1, z]}
            color="#ffdabc"
            distance={12}
            intensity={11.1}
            decay={1.4}
          />
        ))}
      </group>
    </>
  );
}

function useCanvasTexture(
  draw: (c: CanvasRenderingContext2D, s: number) => void,
  repeat: [number, number],
) {
  const texture = useMemo(() => {
    const s = 256,
      cv = document.createElement("canvas");
    cv.width = cv.height = s;
    draw(cv.getContext("2d")!, s);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function Glow({ intensity, color = LED }: { intensity: number; color?: string }) {
  return (
    <meshStandardMaterial
      color={color}
      emissive={color}
      emissiveIntensity={intensity}
      toneMapped={false}
    />
  );
}

// Flush-mounted exit assembly. All offsets are relative to the wall surface.
function ExitDoor({
  x,
  wall,
  sign,
  back = false,
}: {
  x: number;
  wall: number;
  sign: THREE.Texture;
  back?: boolean;
}) {
  return (
    <group position={[x, back ? (ROWS - 1) * ROW_RISE : 0, wall]} rotation-y={back ? Math.PI : 0}>
      <mesh position={[0, 1.38, 0.065]}>
        <boxGeometry args={[1.74, 2.76, 0.13]} />
        <meshStandardMaterial color="#18171b" metalness={0.32} roughness={0.58} />
      </mesh>
      <mesh position={[0, 1.32, 0.14]}>
        <boxGeometry args={[1.51, 2.62, 0.046]} />
        <meshStandardMaterial color="#382b28" roughness={0.65} />
      </mesh>
      <mesh position={[0, 1.17, 0.2]}>
        <boxGeometry args={[1.32, 0.085, 0.09]} />
        <meshStandardMaterial color="#978a76" metalness={0.55} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.18, 0.17]}>
        <boxGeometry args={[1.49, 0.31, 0.02]} />
        <meshStandardMaterial color="#403d3c" metalness={0.45} />
      </mesh>
      <mesh position={[0, 3.15, 0.06]}>
        <boxGeometry args={[1.07, 0.56, 0.12]} />
        <meshStandardMaterial color="#131714" />
      </mesh>
      <mesh position={[0, 3.15, 0.124]}>
        <planeGeometry args={[0.99, 0.48]} />
        <meshBasicMaterial map={sign} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Room({ dark }: { dark: boolean }) {
  const carpet = useCanvasTexture(
    (c, s) => {
      c.fillStyle = "#1a1418";
      c.fillRect(0, 0, s, s);
      for (let i = 0; i < 3000; i++) {
        c.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "84,54,55"},0.3)`;
        c.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    },
    [14, 14],
  );
  const panel = useCanvasTexture(
    (c, s) => {
      c.fillStyle = WALL;
      c.fillRect(0, 0, s, s);
      // Absorptive wall panels, with closely spaced ribbing and recessed joints.
      for (let x = 0; x < s; x += 8) {
        c.fillStyle = "#1b191c";
        c.fillRect(x, 0, 3, s);
        c.fillStyle = "#534a41";
        c.fillRect(x + 3, 0, 1, s);
      }
      const wash = c.createLinearGradient(0, 0, 0, s);
      wash.addColorStop(0, "rgba(0,0,0,.4)");
      wash.addColorStop(0.55, "rgba(0,0,0,0)");
      wash.addColorStop(1, "rgba(0,0,0,.82)");
      c.fillStyle = wash;
      c.fillRect(0, 0, s, s);
      c.fillStyle = "#06080d";
      c.fillRect(0, 0, 6, s);
    },
    [8, 1],
  );
  // Recessed two-way speakers behind perforated fabric. The recess and
  // driver rings share a texture to keep the side walls inexpensive to draw.
  const grille = useCanvasTexture(
    (c, size) => {
      c.fillStyle = "#121115";
      c.fillRect(0, 0, size, size);
      for (const [y, radius] of [
        [67, 35],
        [163, 73],
      ]) {
        c.save();
        c.translate(size / 2, y);
        c.scale(1, 0.63);
        const cone = c.createRadialGradient(0, 0, 0, 0, 0, radius);
        cone.addColorStop(0, "#25252a");
        cone.addColorStop(0.34, "#101014");
        cone.addColorStop(0.8, "#24252a");
        cone.addColorStop(0.93, "#0b0c10");
        cone.addColorStop(1, "#39383c");
        c.fillStyle = cone;
        c.beginPath();
        c.arc(0, 0, radius, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      c.fillStyle = "#050509";
      for (let y = 0; y < size; y += 4)
        for (let x = 0; x < size; x += 6) c.fillRect(x + (y % 8 ? 3 : 0), y, 3, 2);
      c.fillStyle = "#96816a";
      c.fillRect(116, 238, 24, 3);
    },
    [1, 1],
  );
  const speakerCase = useMemo(() => new RoundedBoxGeometry(0.88, 1.38, 0.36, 1, 0.055), []);
  // Diffuse reflected light on the acoustic tiles, strongest nearest the screen.
  const bounce = useCanvasTexture(
    (c, size) => {
      const g = c.createRadialGradient(size / 2, size, 0, size / 2, size, size * 0.86);
      g.addColorStop(0, "#99b7eb");
      g.addColorStop(0.5, "#5f6e91");
      g.addColorStop(1, "#1b2032");
      c.fillStyle = g;
      c.fillRect(0, 0, size, size);
      c.fillStyle = "rgba(0,0,0,.6)";
      for (let i = 0; i < size; i += 32) c.fillRect(i, 0, 1, size);
    },
    [1, 1],
  );
  // Recessed aisle lights. Bake the hood and the soft downward pool
  // into the wainscot so low-end phones need no extra lights or overlays.
  const guide = useCanvasTexture(
    (c, size) => {
      c.fillStyle = "#000";
      c.fillRect(0, 0, size, size);
      c.translate(size / 2, size * 0.62);
      const wash = c.createRadialGradient(0, 0, 0, 0, 0, 111);
      wash.addColorStop(0, "#ffb766");
      wash.addColorStop(0.19, "#ad582c");
      wash.addColorStop(0.65, "#50261a");
      wash.addColorStop(1, "#000");
      c.fillStyle = wash;
      c.beginPath();
      c.moveTo(-10, 0);
      c.lineTo(10, 0);
      c.quadraticCurveTo(29, 50, 93, 110);
      c.lineTo(-93, 110);
      c.quadraticCurveTo(-29, 50, -10, 0);
      c.fill();
      c.fillStyle = "#291e16";
      c.fillRect(-14, -10, 28, 11);
      c.fillStyle = "#ffdc96";
      c.fillRect(-9, -2, 18, 4);
    },
    [8, 1],
  );
  const exit = useCanvasTexture(
    (c, size) => {
      c.fillStyle = "#0e312d";
      c.fillRect(0, 0, size, size);
      c.fillStyle = "#91b5ba";
      c.font = "bold 84px sans-serif";
      c.textAlign = "center";
      c.fillText("EXIT", size / 2, 159);
      c.strokeStyle = "#516964";
      c.lineWidth = 6;
      c.strokeRect(5, 56, 246, 140);
    },
    [1, 1],
  );
  const lamps = useHouseLighting(dark, guide);
  const depth = BACK - FRONT,
    midZ = (FRONT + BACK) / 2;
  const sconces = [-12.5, -6.25, 0, 6.25];
  return (
    <group>
      <Lights group={lamps.group} ambient={lamps.ambient} />
      {/* floor */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, midZ]}>
        <planeGeometry args={[ROOM_W, depth]} />
        <meshStandardMaterial map={carpet} roughness={1} />
      </mesh>
      {/* Recessed ceiling bays with individually masked downlights. */}
      <mesh rotation-x={Math.PI / 2} position={[0, ROOM_H, midZ]}>
        <planeGeometry args={[ROOM_W, depth]} />
        <meshStandardMaterial
          color="#211c20"
          emissive="white"
          emissiveMap={bounce}
          emissiveIntensity={0.036}
          roughness={0.92}
        />
      </mesh>
      {[-12, -8, -4, 0, 4, 8].map((z) => (
        <group key={z} position={[0, ROOM_H - 0.12, z]}>
          <mesh>
            <boxGeometry args={[ROOM_W, 0.24, 0.48]} />
            <meshStandardMaterial color="#181619" />
          </mesh>
          {[-9, -4.5, 4.5, 9].map((x) => (
            <mesh
              material={lamps.ceiling}
              key={x}
              position={[x, -0.13, 0]}
              rotation-x={Math.PI / 2}
            >
              <circleGeometry args={[0.076, 14]} />
            </mesh>
          ))}
        </group>
      ))}
      {[-1, 1].map((side) => (
        <ExitDoor key={side} x={side * 11.54} wall={FRONT} sign={exit} />
      ))}
      {/* side walls: acoustic panels, dim sconces and surround speakers */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[(s * ROOM_W) / 2, ROOM_H / 2, midZ]} rotation-y={(-s * Math.PI) / 2}>
            <planeGeometry args={[depth, ROOM_H]} />
            <meshStandardMaterial
              map={panel}
              roughness={0.8}
              emissiveMap={panel}
              emissive="#99baff"
              emissiveIntensity={0.54}
            />
          </mesh>
          {sconces.map((z) => (
            <group key={z} position={[(s * ROOM_W) / 2, 5.5, z]} rotation-y={(-s * Math.PI) / 2}>
              <mesh position={[0, 0, 0.06]}>
                <boxGeometry args={[0.52, 0.72, 0.12]} />
                <meshStandardMaterial color="#191819" roughness={0.75} />
              </mesh>
              <mesh material={lamps.sconce} position={[0, -0.13, 0.12]}>
                <cylinderGeometry args={[0.16, 0.21, 0.34, 16, 1, false, -Math.PI / 2, Math.PI]} />
              </mesh>
              <mesh position={[0, 0.15, 0.12]}>
                <cylinderGeometry args={[0.22, 0.22, 0.32, 16, 1, false, -Math.PI / 2, Math.PI]} />
                <meshStandardMaterial color="#272126" metalness={0.38} />
              </mesh>
            </group>
          ))}
          {[-10.5, -4.25, 2].map((z) => (
            <group key={z} position={[s * (ROOM_W / 2), 7.7, z]} rotation-y={(-s * Math.PI) / 2}>
              <mesh position={[0, 0, 0.12]}>
                <boxGeometry args={[0.5, 0.79, 0.24]} />
                <meshStandardMaterial color="#110f12" />
              </mesh>
              <group position={[0, 0, 0.32]} rotation-x={0.15}>
                <mesh geometry={speakerCase}>
                  <meshStandardMaterial color="#211f23" roughness={0.6} />
                </mesh>
                <mesh position={[0, 0, 0.182]}>
                  <planeGeometry args={[0.79, 1.275]} />
                  <meshStandardMaterial map={grille} roughness={0.9} />
                </mesh>
              </group>
            </group>
          ))}
          <mesh material={lamps.baseboard} position={[s * (ROOM_W / 2 - 0.15), 1.1, midZ]}>
            <boxGeometry args={[0.3, 2.2, depth]} />
          </mesh>
        </group>
      ))}
      {/* back wall with projector port and exit sign */}
      <mesh position={[0, ROOM_H / 2, BACK]} rotation-y={Math.PI}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshStandardMaterial map={panel} roughness={0.8} />
      </mesh>
      <group position={[0, 7.2, BACK]}>
        <mesh position={[0, 0, -0.08]}>
          <boxGeometry args={[3.35, 1.55, 0.16]} />
          <meshStandardMaterial color="#18171b" />
        </mesh>
        <mesh position={[0, 0, -0.17]}>
          <boxGeometry args={[3.08, 1.28, 0.04]} />
          <meshStandardMaterial color="#06080b" roughness={0.19} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0, -0.2]} rotation-y={Math.PI}>
          <ringGeometry args={[0.13, 0.23, 32]} />
          <meshStandardMaterial color="#39383c" metalness={0.5} />
        </mesh>
        <mesh position={[0, 0, -0.2]} rotation-y={Math.PI}>
          <circleGeometry args={[0.13, 32]} />
          <Glow color="#a6c6e5" intensity={0.62} />
        </mesh>
      </group>
      {[-1, 1].map((side) => (
        <ExitDoor key={side} x={side * 10.95} wall={BACK} sign={exit} back />
      ))}
      {/* front wall, dark masking around the screen, low plinth */}
      <mesh position={[0, ROOM_H / 2, FRONT]}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshStandardMaterial map={panel} color="#605f65" roughness={1} />
      </mesh>
      <mesh position={[0, 0.31, FRONT + 1.38]}>
        <boxGeometry args={[SCREEN_W + 0.78, 0.62, 2.76]} />
        <meshStandardMaterial color="#151316" roughness={0.77} />
      </mesh>
      <mesh position={[0, 0.65, FRONT + 1.42]}>
        <boxGeometry args={[SCREEN_W + 0.9, 0.075, 2.84]} />
        <meshStandardMaterial color="#252126" roughness={0.89} />
      </mesh>
      <Risers />
    </group>
  );
}

function Risers() {
  return (
    <>
      {Array.from({ length: ROWS - 1 }, (_, i) => i + 1).map((r) => {
        const start = FIRST_ROW_Z + r * ROW_GAP - ROW_GAP / 2;
        const end = r === ROWS - 1 ? BACK : start + ROW_GAP;
        return (
          <group key={r}>
            <mesh position={[0, (r * ROW_RISE) / 2, (start + end) / 2]}>
              <boxGeometry args={[ROOM_W - 0.6, r * ROW_RISE, end - start]} />
              <meshStandardMaterial color="#20191c" roughness={1} />
            </mesh>
            {[-1, 1].map((side) => (
              <group key={side} position={[side * 5.85, r * ROW_RISE, start]}>
                <mesh position={[0, -ROW_RISE * 0.75, -0.25]}>
                  <boxGeometry args={[1.16, ROW_RISE / 2, 0.5]} />
                  <meshStandardMaterial color="#34252a" roughness={0.92} />
                </mesh>
                {[-0.45, 0.45].map((x) => (
                  <mesh key={x} position={[x, 0.008, 0.065]} rotation-x={-Math.PI / 2}>
                    <circleGeometry args={[0.032, 10]} />
                    <meshBasicMaterial color="#986037" toneMapped={false} />
                  </mesh>
                ))}
              </group>
            ))}
          </group>
        );
      })}
    </>
  );
}

function ScreenFrame() {
  // Wall-mounted unit: big matte-black masking surround, a slim metal bezel, and the panel recess.
  return (
    <group position={[0, SCREEN_Y, SCREEN_Z]}>
      <mesh position={[0, 0, -0.55]}>
        <boxGeometry args={[SCREEN_W + 1.1, SCREEN_H + 0.9, 0.3]} />
        <meshBasicMaterial color="#030303" />
      </mesh>
      <mesh position={[0, 0, -0.2]}>
        <boxGeometry args={[SCREEN_W + 0.32, SCREEN_H + 0.32, 0.4]} />
        <meshStandardMaterial color="#1f222a" roughness={0.72} metalness={0.55} />
      </mesh>
      <mesh position={[0, 0, -0.05]}>
        <boxGeometry args={[SCREEN_W + 0.16, SCREEN_H + 0.16, 0.12]} />
        <meshStandardMaterial color="#020202" roughness={0.6} />
      </mesh>
    </group>
  );
}

const eps = (v: number) => (Math.abs(v) < 1e-10 ? 0 : v);
// Port of three's CSS3DRenderer math for a single element (the movie screen).
function CssSync({
  spill,
  outer,
  cam,
  obj,
}: {
  outer: RefObject<HTMLDivElement | null>;
  cam: RefObject<HTMLDivElement | null>;
  obj: RefObject<HTMLDivElement | null>;
  spill: RefObject<HTMLDivElement | null>;
}) {
  const { camera, size } = useThree();
  const objCss = useMemo(() => {
    const e = new THREE.Matrix4().compose(
      new THREE.Vector3(0, SCREEN_Y, SCREEN_Z + 0.01),
      new THREE.Quaternion(),
      new THREE.Vector3(SCREEN_W / SCREEN_PX_W, SCREEN_W / SCREEN_PX_W, 1),
    ).elements;
    return `translate(-50%,-50%) matrix3d(${[e[0], e[1], e[2], e[3], -e[4], -e[5], -e[6], -e[7], e[8], e[9], e[10], e[11], e[12], e[13], e[14], e[15]].map(eps).join(",")})`;
  }, []);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    invalidate();
  }, [invalidate]);
  const dir = useMemo(() => new THREE.Vector3(), []),
    to = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    if (!outer.current || !cam.current || !obj.current) return;
    const c = camera as THREE.PerspectiveCamera;
    c.updateMatrixWorld();
    const fov = c.projectionMatrix.elements[5] * size.height * 0.5;
    const e = c.matrixWorldInverse.elements;
    const m = [
      e[0],
      -e[1],
      e[2],
      e[3],
      e[4],
      -e[5],
      e[6],
      e[7],
      e[8],
      -e[9],
      e[10],
      e[11],
      e[12],
      -e[13],
      e[14],
      e[15],
    ]
      .map(eps)
      .join(",");
    outer.current.style.perspective = `${fov}px`;
    cam.current.style.transform = `translateZ(${fov}px) matrix3d(${m}) translate(${size.width / 2}px,${size.height / 2}px)`;
    obj.current.style.transform = objCss;
    c.getWorldDirection(dir);
    to.set(0, SCREEN_Y, SCREEN_Z).sub(c.position).normalize();
    const facing = dir.dot(to);
    obj.current.style.visibility = facing > 0.2 ? "visible" : "hidden";
    if (!spill.current || spill.current.style.display !== "block") return;

    // Align the filter using the same camera as the movie. Start below
    // both lower corners so panning never blurs the picture or its controls.
    const projectY = (x: number, y: number) =>
      ((1 - to.set(x, y, SCREEN_Z).project(c).y) * size.height) / 2;
    const bottom = Math.max(
      projectY(-SCREEN_W / 2, SCREEN_Y - SCREEN_H / 2),
      projectY(SCREEN_W / 2, SCREEN_Y - SCREEN_H / 2),
    );
    const top = projectY(0, SCREEN_Y + SCREEN_H / 2);
    const visible = facing > 0.77 && bottom > 0 && bottom < size.height && top < bottom;
    spill.current.style.visibility = visible ? "visible" : "hidden";
    if (visible) {
      spill.current.style.top = Math.round(top) + "px";
      spill.current.style.height = Math.round(2 * (bottom - top)) + "px";
    }
  });
  return null;
}

// All seats as a handful of instanced meshes (few draw calls, solid geometry).
function headrestGeometry() {
  const head = new RoundedBoxGeometry(0.86, 0.34, 0.32, 2, 0.115);
  const position = head.getAttribute("position");
  const normal = head.getAttribute("normal");
  const n = new THREE.Vector3();
  // Crown the cushion very slightly and adjust its normals so highlights
  // roll across the upholstery without extra draw calls.
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    position.setY(i, position.getY(i) + 0.02 - 0.32 * x * x);
    n.fromBufferAttribute(normal, i);
    n.x += 0.64 * x * n.y;
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return head;
}

function Seats() {
  const cushion = useRef<THREE.InstancedMesh>(null);
  const back = useRef<THREE.InstancedMesh>(null);
  const head = useRef<THREE.InstancedMesh>(null);
  const shell = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const cups = useRef<THREE.InstancedMesh>(null);
  const n = ROWS * PER_ROW;
  const cloth = useCanvasTexture(
    (context, size) => {
      context.fillStyle = "#f5f3f3";
      context.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 3) {
        context.fillStyle = "rgba(44,25,22,.095)";
        context.fillRect(0, y, size, 1);
      }
      for (let i = 0; i < 1800; i++) {
        context.fillStyle = "rgba(10,5,3,.12)";
        context.fillRect(Math.random() * size, Math.random() * size, 1, 2);
      }
    },
    [2, 1],
  );
  const geos = useMemo(
    () => ({
      head: headrestGeometry(),
      cushion: new RoundedBoxGeometry(0.84, 0.26, 0.74, 1, 0.09),
      back: new RoundedBoxGeometry(0.82, 0.91, 0.24, 1, 0.1),
      shell: new RoundedBoxGeometry(0.88, 1.06, 0.1, 1, 0.04),
      arm: new RoundedBoxGeometry(0.13, 0.82, 0.8, 1, 0.05),
    }),
    [],
  );
  useLayoutEffect(() => {
    const m = new THREE.Object3D();
    let i = 0,
      a = 0;
    for (let r = 0; r < ROWS; r++)
      for (let s = 0; s < PER_ROW; s++, i++) {
        const x = seatX(s),
          y = r * ROW_RISE,
          z = FIRST_ROW_Z + r * ROW_GAP - 0.0018 * x * x;
        const set = (
          mesh: THREE.InstancedMesh | null,
          idx: number,
          px: number,
          py: number,
          pz: number,
          rx = 0,
        ) => {
          m.position.set(px, py, pz);
          m.rotation.set(rx, 0, 0);
          m.updateMatrix();
          mesh?.setMatrixAt(idx, m.matrix);
        };
        set(cushion.current, i, x, y + 0.5, z);
        set(back.current, i, x, y + 1.0, z + 0.4, 0.16);
        set(head.current, i, x, y + 1.41, z + 0.5, 0.16);
        set(shell.current, i, x, y + 0.95, z + 0.5, 0.16);
        for (const sx of [-0.455, 0.455]) {
          set(arms.current, a, x + sx, y + 0.4, z + 0.05);
          set(cups.current, a, x + sx, y + 0.83, z - 0.28);
          a++;
        }
      }
    [cushion, back, shell, arms, cups, head].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
  }, []);
  return (
    <>
      <instancedMesh ref={cushion} args={[geos.cushion, undefined, n]}>
        <meshStandardMaterial color="#54232b" roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={head} args={[geos.head, undefined, n]}>
        <meshStandardMaterial map={cloth} color="#792b37" roughness={0.49} />
      </instancedMesh>
      <instancedMesh ref={back} args={[geos.back, undefined, n]}>
        <meshStandardMaterial color="#672030" roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={shell} args={[geos.shell, undefined, n]}>
        <meshStandardMaterial color="#321b22" roughness={0.73} />
      </instancedMesh>
      <instancedMesh ref={arms} args={[geos.arm, undefined, n * 2]}>
        <meshStandardMaterial color="#211c20" roughness={0.87} />
      </instancedMesh>
      <instancedMesh ref={cups} args={[undefined, undefined, n * 2]}>
        <cylinderGeometry args={[0.055, 0.055, 0.04, 12]} />
        <meshStandardMaterial color="#110f14" roughness={0.9} metalness={0.25} />
      </instancedMesh>
    </>
  );
}

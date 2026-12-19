// Real WebGL auditorium (React Three Fiber). The movie screen itself stays a DOM
// element synced by a CSS-3D camera so each device's player is interactive.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
} from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface View {
  yaw: number;
  pitch: number;
  invalidate?: () => void;
}

// World units ≈ metres. Screen faces +z; the viewer sits in a seat in the back row.
const ROOM_W = 26,
  ROOM_H = 13,
  FRONT = -15,
  BACK = 10;
const SCREEN_W = 18.5,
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
const WALL = "#3e3131",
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
  // House lights dim separately from the DOM movie and its controls.
  return (
    <div className="absolute inset-0 bg-black">
      <div
        className="absolute inset-0 transition-opacity duration-[1600ms] motion-reduce:transition-none"
        style={{ opacity: dark ? 0.53 : 1 }}
      >
        <Auditorium
          dark={dark}
          backdrop={backdrop}
          zoomed={zoomed}
          viewRef={viewRef}
          outer={outer}
          cam={cam}
          obj={obj}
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
}: {
  dark: boolean;
  backdrop: string | null;
  zoomed: boolean;
  viewRef: MutableRefObject<View>;
  outer: RefObject<HTMLDivElement | null>;
  cam: RefObject<HTMLDivElement | null>;
  obj: RefObject<HTMLDivElement | null>;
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
      <Lights />
      <ScreenSpill active={dark} screen={obj} backdrop={backdrop} />
      <Room />
      <ScreenFrame />
      <CssSync outer={outer} cam={cam} obj={obj} />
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
    const usableHeight = Math.max(0.5, 1 - 184 / size.height);
    const visibleHeight = zoomed
      ? Math.max(SCREEN_H / usableHeight, SCREEN_W / (aspect * 0.96))
      : Math.max(21.4, SCREEN_W / (aspect * 0.85), SCREEN_H / usableHeight);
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

// Two broad, overlapping pools of reflected light fall away from the screen.
// Sample a tiny frame on the CPU, never the WebGL canvas. A protected iframe
// or a video without CORS keeps the static colour of the title artwork.
function ScreenSpill({
  active,
  screen,
  backdrop,
}: {
  active: boolean;
  screen: RefObject<HTMLDivElement | null>;
  backdrop: string | null;
}) {
  const left = useRef<THREE.PointLight>(null);
  const right = useRef<THREE.PointLight>(null);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    const lights = [left.current!, right.current!];
    // A single, steady wash is enough under reduced motion.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 4;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    let stopped = false;
    let live = false;
    const tint = new THREE.Color();
    const sample = (source: HTMLImageElement | HTMLVideoElement, smooth: boolean) => {
      try {
        context.drawImage(source, 0, 0, 8, 4);
        const pixels = context.getImageData(0, 0, 8, 4).data;
        let changed = false;
        lights.forEach((light, side) => {
          let r = 0,
            g = 0,
            b = 0;
          for (let y = 0; y < 4; y++)
            for (let x = side * 4; x < side * 4 + 4; x++) {
              const i = (y * 8 + x) * 4;
              r += pixels[i];
              g += pixels[i + 1];
              b += pixels[i + 2];
            }
          // A small neutral component imitates diffusion in the upholstery.
          const scale = 1 / (16 * 255);
          tint.setRGB(0.09 + r * scale, 0.09 + g * scale, 0.09 + b * scale);
          const c = light.color;
          if (Math.abs(tint.r - c.r) + Math.abs(tint.g - c.g) + Math.abs(tint.b - c.b) > 0.035) {
            c.lerp(tint, smooth ? 0.38 : 1);
            changed = true;
          }
        });
        if (changed) invalidate();
      } catch {
        // A tainted canvas cannot be sampled again.
        stopped = true;
      }
    };
    const artwork = new Image();
    if (backdrop) {
      artwork.crossOrigin = "anonymous";
      artwork.onload = () => {
        if (!stopped && !live) sample(artwork, false);
      };
      artwork.src = backdrop;
    }
    let timer: number | undefined;
    if (active && !reduced) {
      let last = -1;
      let delay = 400;
      let stalls = 0;
      let nextTick = performance.now() + delay;
      const tick = () => {
        if (stopped) return;
        const video = screen.current?.querySelector("video");
        if (!video) return;
        if (!document.hidden && video.readyState >= 2 && video.currentTime !== last) {
          // Back off lighting updates when the device is missing frame deadlines.
          const late = performance.now() - nextTick;
          // Hold the last reflection on software renderers that cannot keep up.
          stalls = late > 500 ? stalls + 1 : 0;
          if (stalls >= 2) return;
          delay = late > 180 ? Math.min(2400, delay * 2) : Math.max(400, delay - 100);
          live = true;
          last = video.currentTime;
          sample(video, true);
        }
        nextTick = performance.now() + delay;
        if (!stopped) timer = window.setTimeout(tick, delay);
      };
      timer = window.setTimeout(tick, delay);
    }
    return () => {
      stopped = true;
      artwork.onload = null;
      window.clearTimeout(timer);
    };
  }, [active, screen, backdrop, invalidate]);
  return (
    <>
      <pointLight
        ref={left}
        intensity={active ? 104 : 62}
        position={[-4.8, SCREEN_Y + 2, SCREEN_Z + 2]}
        color="#dce3ed"
        distance={34}
        decay={1.28}
      />
      <pointLight
        ref={right}
        intensity={active ? 104 : 62}
        position={[4.8, SCREEN_Y + 2, SCREEN_Z + 2]}
        color="#dce3ed"
        distance={34}
        decay={1.28}
      />
    </>
  );
}

function Lights() {
  return (
    <>
      <hemisphereLight args={["#f6ece0", "#15131a", 1.08]} />
      <group>
        {[-1, 1].flatMap((s) =>
          [-10, 1].map((z) => (
            <pointLight
              key={`${s}${z}`}
              position={[s * (ROOM_W / 2 - 1.2), 6, z]}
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

function Room() {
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
        c.fillStyle = "#524041";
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
  const depth = BACK - FRONT,
    midZ = (FRONT + BACK) / 2;
  const sideLedZ = [-12, -6, 0, 6];
  return (
    <group>
      {/* floor */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, midZ]}>
        <planeGeometry args={[ROOM_W, depth]} />
        <meshStandardMaterial map={carpet} roughness={1} />
      </mesh>
      {/* Recessed ceiling bays and dimmable perimeter lighting. */}
      <mesh rotation-x={Math.PI / 2} position={[0, ROOM_H, midZ]}>
        <planeGeometry args={[ROOM_W, depth]} />
        <meshStandardMaterial color="#211c20" roughness={0.92} />
      </mesh>
      {[-12, -8, -4, 0, 4, 8].map((z) => (
        <group key={z} position={[0, ROOM_H - 0.12, z]}>
          <mesh>
            <boxGeometry args={[ROOM_W, 0.24, 0.48]} />
            <meshStandardMaterial color="#181619" />
          </mesh>
          {[-9, -4.5, 4.5, 9].map((x) => (
            <mesh key={x} position={[x, -0.13, 0]} rotation-x={Math.PI / 2}>
              <circleGeometry args={[0.076, 14]} />
              <Glow intensity={1.15} color="#cda77f" />
            </mesh>
          ))}
        </group>
      ))}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 11.2, 2.21, FRONT + 1.69]}>
            <boxGeometry args={[1.42, 2.58, 0.14]} />
            <meshStandardMaterial color="#322829" />
          </mesh>
          <mesh position={[side * 11.2, 2.1, FRONT + 1.8]}>
            <boxGeometry args={[1.29, 0.07, 0.1]} />
            <meshStandardMaterial color="#4e5662" metalness={0.5} />
          </mesh>
          <mesh position={[side * 11.2, 3.86, FRONT + 1.72]}>
            <planeGeometry args={[0.82, 0.48]} />
            <meshBasicMaterial map={exit} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* side walls: acoustic panels, dim sconces and surround speakers */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[(s * ROOM_W) / 2, ROOM_H / 2, midZ]} rotation-y={(-s * Math.PI) / 2}>
            <planeGeometry args={[depth, ROOM_H]} />
            <meshStandardMaterial map={panel} roughness={0.8} />
          </mesh>
          {sideLedZ.map((z) => (
            <mesh key={z} position={[s * (ROOM_W / 2 - 0.06), 4.6, z]}>
              <boxGeometry args={[0.04, 2.2, 0.055]} />
              <Glow intensity={0.38} />
            </mesh>
          ))}
          {[-10.5, -4.5, 2.5].map((z) => (
            <group
              key={z}
              position={[s * (ROOM_W / 2 - 0.55), 7.4, z]}
              rotation-y={-s * 1.05}
              rotation-x={0.17}
            >
              <mesh>
                <boxGeometry args={[0.94, 1.55, 0.54]} />
                <meshStandardMaterial color="#17161a" />
              </mesh>
              {[0.4, -0.27].map((y) => (
                <mesh key={y} position={[0, y, 0.28]}>
                  <ringGeometry args={y > 0 ? [0.12, 0.18, 24] : [0.28, 0.36, 28]} />
                  <meshStandardMaterial color="#343b4c" />
                </mesh>
              ))}
            </group>
          ))}
          {/* wainscot + cove light */}
          <mesh position={[s * (ROOM_W / 2 - 0.15), 1.1, midZ]}>
            <boxGeometry args={[0.3, 2.2, depth]} />
            <meshStandardMaterial color="#2c2021" roughness={0.7} />
          </mesh>
          <mesh position={[s * (ROOM_W / 2 - 0.32), 2.22, midZ]}>
            <boxGeometry args={[0.04, 0.04, depth]} />
            <Glow intensity={0.35} />
          </mesh>
        </group>
      ))}
      {/* back wall with projector port and exit sign */}
      <mesh position={[0, ROOM_H / 2, BACK]} rotation-y={Math.PI}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshStandardMaterial map={panel} roughness={0.8} />
      </mesh>
      <mesh position={[0, 8.9, BACK - 0.05]} rotation-y={Math.PI}>
        <planeGeometry args={[1.4, 0.8]} />
        <Glow intensity={0.3} color="#cfe6ff" />
      </mesh>
      <mesh position={[-9, 3.6, BACK - 0.05]} rotation-y={Math.PI}>
        <planeGeometry args={[1.4, 0.83]} />
        <meshBasicMaterial map={exit} toneMapped={false} />
      </mesh>
      {/* Pleated stage returns in dark garnet. One corrugated mesh per side. */}
      {[-1, 1].map((side) => (
        <Curtain side={side} key={side} />
      ))}
      {/* front wall, dark masking around the screen, low plinth */}
      <mesh position={[0, ROOM_H / 2, FRONT]}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshStandardMaterial color="#201a1b" roughness={1} />
      </mesh>
      <mesh position={[0, 0.45, FRONT + 1.6]}>
        <boxGeometry args={[ROOM_W - 2, 0.9, 3.2]} />
        <meshStandardMaterial color="#0b0c12" roughness={0.6} />
      </mesh>
      <Risers />
    </group>
  );
}

function Curtain({ side }: { side: number }) {
  const geometry = useMemo(() => {
    const fabric = new THREE.PlaneGeometry(2.9, 9.5, 80, 1);
    const positions = fabric.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      positions.setZ(i, Math.sin(16 * x) * 0.12 + Math.sin(32 * x) * 0.025);
    }
    fabric.computeVertexNormals();
    return fabric;
  }, []);
  return (
    <mesh position={[side * 11.25, 8.22, FRONT + 0.8]} geometry={geometry}>
      <meshStandardMaterial color="#622431" roughness={0.91} side={THREE.DoubleSide} />
    </mesh>
  );
}

function Risers() {
  return (
    <>
      {Array.from({ length: ROWS - 1 }, (_, i) => i + 1).map((r) => {
        const start = FIRST_ROW_Z + r * ROW_GAP - ROW_GAP / 2 + 0.2;
        const end = r === ROWS - 1 ? BACK : start + ROW_GAP;
        return (
          <group key={r}>
            <mesh position={[0, (r * ROW_RISE) / 2, (start + end) / 2]}>
              <boxGeometry args={[ROOM_W - 0.6, r * ROW_RISE, end - start]} />
              <meshStandardMaterial color="#20191c" roughness={1} />
            </mesh>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * 5.85, r * ROW_RISE + 0.008, start + 0.04]}>
                <boxGeometry args={[0.65, 0.014, 0.035]} />
                <Glow intensity={0.55} color="#c0a37d" />
              </mesh>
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
        <boxGeometry args={[SCREEN_W + 4, SCREEN_H + 2.4, 0.3]} />
        <meshBasicMaterial color="#030303" />
      </mesh>
      <mesh position={[0, 0, -0.2]}>
        <boxGeometry args={[SCREEN_W + 0.5, SCREEN_H + 0.5, 0.4]} />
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
  outer,
  cam,
  obj,
}: {
  outer: RefObject<HTMLDivElement | null>;
  cam: RefObject<HTMLDivElement | null>;
  obj: RefObject<HTMLDivElement | null>;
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
    obj.current.style.visibility = dir.dot(to) > 0.2 ? "visible" : "hidden";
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
          z = FIRST_ROW_Z + r * ROW_GAP - 0.006 * x * x;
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
        for (const sx of [-0.48, 0.48]) {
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
        <meshStandardMaterial map={cloth} color="#803341" roughness={0.56} />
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
        <cylinderGeometry args={[0.07, 0.07, 0.06, 12]} />
        <meshStandardMaterial color="#110f14" roughness={0.9} metalness={0.25} />
      </instancedMesh>
    </>
  );
}

// Real WebGL auditorium (React Three Fiber). The movie screen itself stays a DOM
// element (drei <Html transform>) so the host's player iframe / guest video work.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { useLayoutEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";

export interface SeatTag { label: string; talking: boolean }
export interface View { yaw: number; pitch: number }

// World units ≈ metres. Screen faces +z; the viewer sits behind the front rows.
const ROOM_W = 22, ROOM_H = 11, FRONT = -15, BACK = 11;
const SCREEN_W = 16, SCREEN_H = 9, SCREEN_Y = 5.4, SCREEN_Z = FRONT + 0.75;
const EYE = new THREE.Vector3(0, 3.3, 6.4);
const ROWS = 5, PER_ROW = 12, ROW_GAP = 2.4, ROW_RISE = 0.42, FIRST_ROW_Z = -3.4;
const SCREEN_PX_W = 1280; // DOM pixels; scaled to SCREEN_W world units
const DISTANCE_FACTOR = (SCREEN_W / SCREEN_PX_W) * 400; // drei: 1px = distanceFactor/400 units

export function TheatreScene({ dark, zoomed, viewRef, tags, screen }: {
  dark: boolean; zoomed: boolean; viewRef: MutableRefObject<View>; tags: (SeatTag | undefined)[]; screen: ReactNode;
}) {
  return (
    <Canvas dpr={[1, 1.75]} camera={{ fov: 62, near: 0.1, far: 80, position: EYE.toArray() }} gl={{ antialias: true }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; }}>
      <color attach="background" args={["#050405"]} />
      <CameraRig zoomed={zoomed} viewRef={viewRef} />
      <Lights dark={dark} />
      <Room dark={dark} />
      <ScreenUnit screen={screen} />
      <group visible={!zoomed}>
        <Seats />
        {tags.map((t, i) => t && (
          <Html key={i} position={[(seatX(i * 2 + 1)), ROW_RISE * 0 + 1.75, FIRST_ROW_Z]} center zIndexRange={[20, 10]}>
            <span className={`whitespace-nowrap rounded-full px-1.5 py-px text-[9px] font-medium ${t.talking ? "bg-primary text-primary-foreground" : "bg-card/70 text-foreground"}`}
              style={{ opacity: dark && !t.talking ? 0.35 : 0.85 }}>{t.label}</span>
          </Html>
        ))}
      </group>
    </Canvas>
  );
}

const seatX = (i: number) => (i - (PER_ROW - 1) / 2) * 1.05 + (i >= PER_ROW / 2 ? 0.5 : -0.5);

function CameraRig({ zoomed, viewRef }: { zoomed: boolean; viewRef: MutableRefObject<View> }) {
  const { camera, size } = useThree();
  const cur = useRef({ yaw: 0, pitch: 0 });
  const pos = useRef(EYE.clone());
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const cam = camera as THREE.PerspectiveCamera;
    const k = 1 - Math.exp(-14 * dt);
    const ty = zoomed ? 0 : viewRef.current.yaw, tp = zoomed ? 0 : viewRef.current.pitch;
    cur.current.yaw += (ty - cur.current.yaw) * k;
    cur.current.pitch += (tp - cur.current.pitch) * k;
    // Zoom: fly straight to where the screen fills the view.
    const half = THREE.MathUtils.degToRad(cam.fov / 2);
    const aspect = size.width / Math.max(1, size.height - 150);
    const fit = Math.max((SCREEN_H / 2) / Math.tan(half), (SCREEN_W / 2) / (Math.tan(half) * aspect)) * 1.03;
    const target = zoomed ? new THREE.Vector3(0, SCREEN_Y, SCREEN_Z + fit) : EYE;
    pos.current.lerp(target, 1 - Math.exp(-5 * dt));
    cam.position.copy(pos.current);
    const toScreen = Math.atan2(SCREEN_Y - pos.current.y, pos.current.z - SCREEN_Z);
    cam.rotation.order = "YXZ";
    cam.rotation.set(toScreen + THREE.MathUtils.degToRad(cur.current.pitch), THREE.MathUtils.degToRad(-cur.current.yaw), 0);
  });
  return null;
}

function Lights({ dark }: { dark: boolean }) {
  const amb = useRef<THREE.HemisphereLight>(null);
  const sconces = useRef<THREE.Group>(null);
  const screenL = useRef<THREE.PointLight>(null);
  const level = useRef(1);
  useFrame((_, raw) => {
    level.current += ((dark ? 0 : 1) - level.current) * (1 - Math.exp(-1.6 * Math.min(raw, 0.05)));
    const l = level.current;
    if (amb.current) amb.current.intensity = 0.12 + 0.7 * l;
    sconces.current?.children.forEach((c) => { if (c instanceof THREE.PointLight) c.intensity = 2 + 14 * l; });
    if (screenL.current) screenL.current.intensity = 6 + 10 * (1 - l);
  });
  return (
    <>
      <hemisphereLight ref={amb} args={["#ffe7c4", "#2a0a10", 0.8]} />
      <pointLight ref={screenL} position={[0, SCREEN_Y, SCREEN_Z + 4]} color="#cfdcff" distance={30} decay={1.4} />
      <group ref={sconces}>
        {[-1, 1].flatMap((s) => [-9, -2, 5].map((z) => (
          <pointLight key={`${s}${z}`} position={[s * (ROOM_W / 2 - 0.6), 5.5, z]} color="#ffc27a" distance={9} decay={1.6} />
        )))}
      </group>
    </>
  );
}

function useCanvasTexture(draw: (c: CanvasRenderingContext2D, s: number) => void, repeat: [number, number]) {
  return useMemo(() => {
    const s = 256, cv = document.createElement("canvas");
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
}

function Room({ dark }: { dark: boolean }) {
  const carpet = useCanvasTexture((c, s) => {
    c.fillStyle = "#3a0d16"; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 2500; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "120,30,45"},0.25)`; c.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
    c.strokeStyle = "rgba(200,140,60,0.25)"; c.lineWidth = 3;
    for (let y = 0; y <= s; y += 64) for (let x = 0; x <= s; x += 64) { c.beginPath(); c.arc(x, y, 18, 0, Math.PI * 2); c.stroke(); }
  }, [10, 12]);
  const fabric = useCanvasTexture((c, s) => {
    c.fillStyle = "#1c1a1d"; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 4000; i++) { c.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; c.fillRect(Math.random() * s, Math.random() * s, 1, 3); }
  }, [6, 3]);
  const depth = BACK - FRONT, midZ = (FRONT + BACK) / 2;
  const glow = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => { if (glow.current) glow.current.emissiveIntensity = THREE.MathUtils.lerp(glow.current.emissiveIntensity, dark ? 0.15 : 2.2, 0.04); });
  return (
    <group>
      {/* floor + ceiling */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, midZ]}>
        <planeGeometry args={[ROOM_W, depth]} />
        <meshStandardMaterial map={carpet} roughness={1} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position={[0, ROOM_H, midZ]}>
        <planeGeometry args={[ROOM_W, depth]} />
        <meshStandardMaterial color="#141113" roughness={0.9} />
      </mesh>
      {/* ceiling light strips */}
      {[-8, -2, 4].map((z) => (
        <mesh key={z} position={[0, ROOM_H - 0.05, z]} rotation-x={Math.PI / 2}>
          <planeGeometry args={[12, 0.35]} />
          <meshStandardMaterial ref={z === -8 ? glow : undefined} color="#fff3d6" emissive="#ffd99a" emissiveIntensity={2} />
        </mesh>
      ))}
      {/* side walls with acoustic panels and sconces */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * ROOM_W / 2, ROOM_H / 2, midZ]} rotation-y={-s * Math.PI / 2}>
            <planeGeometry args={[depth, ROOM_H]} />
            <meshStandardMaterial map={fabric} roughness={0.95} />
          </mesh>
          {Array.from({ length: 9 }, (_, i) => FRONT + 2 + i * 2.6).map((z) => (
            <mesh key={z} position={[s * (ROOM_W / 2 - 0.08), 5.6, z]}>
              <boxGeometry args={[0.14, 6.5, 2.2]} />
              <meshStandardMaterial color="#2a2326" roughness={1} />
            </mesh>
          ))}
          {[-9, -2, 5].map((z) => (
            <mesh key={z} position={[s * (ROOM_W / 2 - 0.25), 5.5, z]}>
              <boxGeometry args={[0.2, 0.7, 0.4]} />
              <meshStandardMaterial color="#ffd8a0" emissive="#ffb766" emissiveIntensity={dark ? 0.3 : 2.5} />
            </mesh>
          ))}
          {/* wainscot */}
          <mesh position={[s * (ROOM_W / 2 - 0.06), 0.9, midZ]}>
            <boxGeometry args={[0.12, 1.8, depth]} />
            <meshStandardMaterial color="#3b1d12" roughness={0.6} />
          </mesh>
        </group>
      ))}
      {/* back wall + projector window + exit */}
      <mesh position={[0, ROOM_H / 2, BACK]} rotation-y={Math.PI}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshStandardMaterial map={fabric} roughness={0.95} />
      </mesh>
      <mesh position={[0, 8.6, BACK - 0.05]}>
        <planeGeometry args={[1.4, 0.8]} />
        <meshStandardMaterial color="#111" emissive="#bfe2ff" emissiveIntensity={dark ? 3 : 0} />
      </mesh>
      <mesh position={[-8, 3, BACK - 0.05]} rotation-y={Math.PI}>
        <planeGeometry args={[1, 0.4]} />
        <meshStandardMaterial color="#0a3" emissive="#1c4" emissiveIntensity={1.5} />
      </mesh>
      {/* front wall + stage + curtains */}
      <mesh position={[0, ROOM_H / 2, FRONT]}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshStandardMaterial color="#0b0a0b" roughness={1} />
      </mesh>
      <mesh position={[0, 0.4, FRONT + 1.2]}>
        <boxGeometry args={[ROOM_W, 0.8, 2.4]} />
        <meshStandardMaterial color="#1a1012" roughness={0.8} />
      </mesh>
      <Curtain x={-(SCREEN_W / 2 + 1.6)} />
      <Curtain x={SCREEN_W / 2 + 1.6} />
      <Risers />
    </group>
  );
}

function Curtain({ x }: { x: number }) {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(3, ROOM_H - 0.8, 48, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9) * 0.12);
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <mesh geometry={geo} position={[x, (ROOM_H + 0.8) / 2, FRONT + 0.5]}>
      <meshStandardMaterial color="#6e0f1d" roughness={0.75} side={THREE.DoubleSide} />
    </mesh>
  );
}

function Risers() {
  return (
    <>
      {Array.from({ length: ROWS }, (_, r) => r).filter((r) => r > 0).map((r) => (
        <mesh key={r} position={[0, (r * ROW_RISE) / 2, FIRST_ROW_Z + r * ROW_GAP + 0.2]}>
          <boxGeometry args={[ROOM_W - 0.3, r * ROW_RISE, ROW_GAP]} />
          <meshStandardMaterial color="#2d0b12" roughness={1} />
        </mesh>
      ))}
    </>
  );
}

function ScreenUnit({ screen }: { screen: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const { camera } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  // Hide the DOM screen when it's behind the viewer (CSS can't depth-cull it).
  useFrame(() => {
    if (!inner.current) return;
    camera.getWorldDirection(v);
    const toScreen = new THREE.Vector3(0, SCREEN_Y, SCREEN_Z).sub(camera.position).normalize();
    inner.current.style.visibility = v.dot(toScreen) > 0.05 ? "visible" : "hidden";
  });
  return (
    <group position={[0, SCREEN_Y, SCREEN_Z]}>
      {/* matte black frame with depth */}
      <mesh position={[0, 0, -0.25]}>
        <boxGeometry args={[SCREEN_W + 0.5, SCREEN_H + 0.5, 0.45]} />
        <meshStandardMaterial color="#0d0d0f" roughness={0.45} metalness={0.4} />
      </mesh>
      <Html transform distanceFactor={DISTANCE_FACTOR} position={[0, 0, 0.01]} zIndexRange={[5, 0]}>
        <div ref={inner} style={{ width: SCREEN_PX_W, height: (SCREEN_PX_W * SCREEN_H) / SCREEN_W }} className="overflow-hidden bg-[hsl(0_0%_4%)]"
          onPointerDown={(e) => e.stopPropagation()}>
          {screen}
        </div>
      </Html>
    </group>
  );
}

// All seats as a handful of instanced meshes (few draw calls, solid geometry).
function Seats() {
  const red = useRef<THREE.InstancedMesh>(null);
  const back = useRef<THREE.InstancedMesh>(null);
  const shell = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const n = ROWS * PER_ROW;
  useLayoutEffect(() => {
    const m = new THREE.Object3D();
    let i = 0, a = 0;
    for (let r = 0; r < ROWS; r++) for (let s = 0; s < PER_ROW; s++, i++) {
      const x = seatX(s), y = r * ROW_RISE, z = FIRST_ROW_Z + r * ROW_GAP;
      const set = (mesh: THREE.InstancedMesh | null, idx: number, px: number, py: number, pz: number, rx = 0) => {
        m.position.set(px, py, pz); m.rotation.set(rx, 0, 0); m.updateMatrix(); mesh?.setMatrixAt(idx, m.matrix);
      };
      set(red.current, i, x, y + 0.5, z);
      set(back.current, i, x, y + 1.0, z + 0.38, 0.14);
      set(shell.current, i, x, y + 0.95, z + 0.47, 0.14);
      for (const sx of [-0.46, 0.46]) set(arms.current, a++, x + sx, y + 0.42, z + 0.05);
    }
    [red, back, shell, arms].forEach((r) => { if (r.current) r.current.instanceMatrix.needsUpdate = true; });
  }, []);
  return (
    <>
      <instancedMesh ref={red} args={[undefined, undefined, n]}>
        <boxGeometry args={[0.82, 0.2, 0.72]} />
        <meshStandardMaterial color="#9b1c26" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={back} args={[undefined, undefined, n]}>
        <boxGeometry args={[0.8, 0.95, 0.16]} />
        <meshStandardMaterial color="#a3202b" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={shell} args={[undefined, undefined, n]}>
        <boxGeometry args={[0.86, 1.02, 0.06]} />
        <meshStandardMaterial color="#1b1416" roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={arms} args={[undefined, undefined, n * 2]}>
        <boxGeometry args={[0.1, 0.84, 0.78]} />
        <meshStandardMaterial color="#181214" roughness={0.5} />
      </instancedMesh>
    </>
  );
}

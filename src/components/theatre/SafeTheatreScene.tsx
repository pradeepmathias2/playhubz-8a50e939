// Falls back to a flat screen when WebGL is unavailable or the 3D room crashes,
// so a device/GPU problem never takes down the whole theatre page.
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
const TheatreScene = lazy(async () => ({ default: (await import("./TheatreScene")).TheatreScene }));

type Props = ComponentProps<typeof TheatreScene>;

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    const context = c.getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!context;
  } catch {
    return false;
  }
}

function FlatScreen({ screen, zoomed, dark }: Pick<Props, "screen" | "zoomed" | "dark">) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,#232833,#080708_72%)] p-2">
      <div
        aria-hidden
        className="absolute inset-0 bg-black transition-opacity duration-[3400ms] motion-reduce:duration-1000"
        style={{ opacity: dark ? 0.95 : 0 }}
      />
      <div
        aria-hidden
        className="absolute inset-x-[6%] top-[6%] h-px bg-amber-300/20 shadow-[0_0_8px_#de93582b]"
      />
      <div
        style={{
          width: zoomed ? "min(100vw, 177.778dvh)" : "min(88vw, 112dvh)",
        }}
        className="relative aspect-video shrink-0 overflow-hidden motion-safe:transition-[width] rounded-md bg-[hsl(0_0%_4%)] ring-8 ring-[hsl(0_0%_8%)]"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {screen}
      </div>
    </div>
  );
}

class Boundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn("Theatre 3D room failed, using flat screen", e);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function SafeTheatreScene(props: Props) {
  const [mode, setMode] = useState<"pending" | "3d" | "flat">("pending");
  useEffect(() => {
    setMode(hasWebGL() ? "3d" : "flat");
  }, []);
  const flat = <FlatScreen dark={props.dark} screen={props.screen} zoomed={props.zoomed} />;
  if (mode === "pending") return null;
  if (mode === "flat") return flat;
  return (
    <Boundary fallback={flat}>
      <Suspense
        fallback={
          <div
            className="absolute inset-0 grid place-items-center text-sm text-zinc-400"
            role="status"
          >
            Opening theatre…
          </div>
        }
      >
        <TheatreScene {...props} />
      </Suspense>
    </Boundary>
  );
}

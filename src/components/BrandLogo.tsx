import { useLogoMotion } from "@/hooks/use-logo-motion";
import logo from "@/assets/playhub-logo-green.png";
import newYear from "@/assets/new-year.svg";

// Both displays share one drawing. Animate whole layers so a TV doesn't
// have to update dozens of individual sparks on every frame.
function Firework({ side }: { side: "left" | "right" }) {
  return (
    <svg className={"reel-burst reel-burst-" + side} viewBox="-110 -110 220 220" focusable="false">
      <path
        className="reel-flare"
        fill="currentColor"
        d="M0-97L8-30H-8ZM48-83L22-22L9-30ZM84-49L30-9L22-22ZM98 0L30 8V-8ZM84 49L22 22L30 9ZM49 84L9 30L22 22ZM0 98L-8 30H8ZM-49 84L-22 22L-9 30ZM-84 49L-30 9L-22 22ZM-98 0L-30-8V8ZM-84-49L-22-22L-30-9ZM-49-84L-9-30L-22-22Z"
      />
      <path
        className="reel-embers"
        d="M-23-82L-22-80M22-80L23-82M59-59L60-60M80-22L82-23M80 22L82 23M59 59L60 60M22 80L23 82M-22 80L-23 82M-59 59L-60 60M-80 22L-82 23M-80-22L-82-23M-59-59L-60-60"
        stroke="#fff8d9"
        strokeWidth="14"
        strokeLinecap="round"
      />
      <path className="reel-star" fill="#fffbe1" d="M0-36Q5-5 32 0Q5 5 0 36Q-5 5-32 0Q-5-5 0-36Z" />
    </svg>
  );
}

export function BrandLogo({ className = "w-36" }: { className?: string }) {
  const motion = useLogoMotion();
  return (
    <span className={`reel-logo relative block shrink-0 ${className}`}>
      <img
        src={logo}
        alt="PlayHub"
        width={1405}
        height={330}
        className="block h-auto w-full"
        decoding="async"
      />
      <span
        aria-hidden
        className="reel-trim"
        data-motion={motion === undefined ? "auto" : motion ? "on" : "off"}
      >
        <img src={newYear} alt="" width={1545} height={515} />
        <Firework side="left" />
        <Firework side="right" />
      </span>
    </span>
  );
}

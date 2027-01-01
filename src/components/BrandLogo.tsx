import { useId } from "react";
import { useLogoMotion } from "@/hooks/use-logo-motion";
import logo from "@/assets/playhub-logo-green.png";
import newYear from "@/assets/new-year.svg";

// Animate groups instead of individual particles in the always-visible masthead.
// The irregular spacing and different lengths keep the two shells from looking flat.
function Firework({ side }: { side: "left" | "right" }) {
  const id = useId();
  const light = `url(#${id})`;
  return (
    <svg className={"reel-burst reel-burst-" + side} viewBox="-120 -120 240 240" focusable="false">
      <defs>
        <radialGradient id={id}>
          <stop stopColor="white" />
          <stop offset=".16" stopColor="currentColor" stopOpacity=".85" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="reel-rocket" fill="#ffba57">
        <ellipse rx="15" ry="77" cy="45" fill={light} opacity=".66" />
        <path d="M-5 0Q-4 47 4 119Q5 49 5 0Z" />
        <path d="M0 2L2 79" stroke="white" strokeWidth="4" />
        <path
          d="M-6 48l-1 8m17 5 2 6M-3 91v8m16-15 1 5m-24-17v3m15 38v3"
          stroke="#fff6bd"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle r="23" fill={light} />
        <circle r="7" fill="white" />
      </g>
      <g className="reel-flare">
        <circle r="106" fill={light} opacity=".42" />
        <path
          fill="currentColor"
          d="M0-9Q-21-46-13-110Q-10-50 0-9M3-8Q9-43 37-81Q21-45 3-8M8-6Q44-69 79-83Q47-54 8-6M9-3Q48-31 95-33Q53-22 9-3M11 1Q65-7 114 16Q61 4 11 1M7 4Q59 15 81 48Q49 23 7 4M5 7Q48 40 56 96Q34 44 5 7M1 10Q21 45 8 83Q11 45 1 10M-3 9Q-12 46-41 99Q-24 45-3 9M-7 6Q-58 27-89 83Q-51 46-7 6M-10 2Q-56 22-94 21Q-58 10-10 2M-8-2Q-47-20-112-26Q-56-10-8-2M-7-5Q-48-46-73-48Q-48-38-7-5M-4-6Q-30-71-69-96Q-43-69-4-6"
        />
        <path
          fill="none"
          stroke="white"
          strokeOpacity=".76"
          strokeWidth="3.5"
          d="M5-22L9-64M16-14L50-49M18-6L69-13M21 7L59 30M12 16L30 58M-3 21L-12 81M-16 17L-42 56M-24 12L-69 43M-18 0L-77 1M-14-8L-76-31M-12-19L-40-57"
        />
      </g>
      <g className="reel-embers">
        <path
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="11"
          d="M-13-110v1M37-81v1M79-83v1M95-33v1M114 16v1M81 48v1M56 96v1M8 83v1M-41 99v1M-89 83v1M-94 21v1M-112-26v1M-73-48v1M-69-96v1"
        />
        <path
          fill="white"
          d="M-13-130l3 17 12 3-12 3-3 17-3-17-12-3 12-3ZM95-51l3 15 11 3-11 3-3 15-3-15-11-3 11-3ZM-89 65l3 15 11 3-11 3-3 15-3-15-11-3 11-3ZM56 78l3 15 11 3-11 3-3 15-3-15-11-3 11-3Z"
        />
      </g>
      <circle className="reel-star" r="46" fill={light} />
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

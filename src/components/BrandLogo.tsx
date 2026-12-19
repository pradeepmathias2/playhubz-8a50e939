import { Snowflake } from "lucide-react";
import { useSnow } from "@/hooks/use-snow";
import logo from "@/assets/playhub-logo-green.png";

// The decoration uses the original artwork's coordinates so it stays pinned
// to the same letters at every logo size, without moving the navigation.
function HolidayTrim() {
  return (
    <svg
      aria-hidden
      focusable="false"
      className="pointer-events-none absolute inset-0 size-full overflow-visible"
      viewBox="0 0 1405 330"
    >
      {/* Folded velvet cap and a low, fluffy brim on the film reel. */}
      <g transform="translate(16 0) rotate(17 123 52)">
        <path fill="#a50f29" d="M-9 56Q-39 77-66 132Q-104-35 4-85Q122-149 251 26L133 69Z" />
        <path
          fill="#f34246"
          d="M-72 105C-91 7-28-95 54-103C146-115 212-39 251 27L18 62Q12-11-23 7Q-58 21-72 105"
        />
        <path fill="#ff7871" d="M-50-15Q28-147 164-42Q42-104-50-15" />
        <path fill="#c41935" d="M-11 3Q32-32 102-10Q28-11 61 51L13 49Z" />
        <path
          fill="#bccce6"
          d="M-10 24Q118-10 248 9Q282 13 266 65Q263 82 237 77Q114 57-1 91Q-31 92-28 56Q-28 33-10 24"
        />
        <path
          fill="#fff"
          d="M-24 47Q-31 15 15 16Q27 3 49 9Q68-4 97 1Q111-8 138-2Q165-10 177-1Q192-7 214 1Q260-4 268 20Q286 34 265 58Q245 67 220 56Q201 61 174 52Q153 57 131 51Q113 58 96 54Q79 62 54 59Q34 70 16 66Q-22 88-24 47"
        />
        <circle cx="-67" cy="129" r="40" fill="#cad7ef" />
        <path
          fill="white"
          d="M-103 120Q-109 98-88 98Q-80 80-63 91Q-39 83-39 103Q-18 109-30 129Q-32 147-54 143Q-62 158-81 148Q-106 149-103 120"
        />
      </g>
      {/* Snow follows the flat tops, the A peak and the two arms of Y. */}
      <g fill="#fcfeff" stroke="#cbdcf6" strokeWidth="4" strokeLinejoin="round">
        <path d="M355 119Q361 101 378 105Q390 87 407 98Q442 79 456 102Q481 98 482 124Q462 118 448 121L441 138L435 122Q397 117 355 125Z" />
        <path d="M506 123Q504 105 520 106Q541 81 556 115L554 125Q529 118 506 123Z" />
        <path d="M670 159Q681 133 694 124Q697 100 717 103Q741 90 747 126L763 151Q739 144 724 127Q700 147 670 159Z" />
        <path d="M783 120Q788 93 807 102Q818 89 828 104L842 127Q823 116 783 120ZM874 127Q888 94 900 103Q924 84 935 118Q900 120 874 127Z" />
        <path d="M949 125Q947 105 966 106Q980 84 997 114L999 123Q974 117 949 125ZM1040 122Q1044 98 1055 105Q1080 85 1090 121Z" />
        <path d="M1109 124Q1109 106 1121 107Q1137 81 1156 117L1153 124ZM1210 125Q1212 102 1228 103Q1251 84 1259 120Z" />
        <path d="M1274 124Q1273 99 1295 104Q1309 88 1324 99Q1348 75 1369 102Q1390 98 1399 130Q1374 118 1355 122L1348 139L1341 122Q1300 117 1274 124Z" />
      </g>
    </svg>
  );
}

// Each HTML track has the height of the fall, even when the artwork
// is scaled for a small phone. Delays start the flakes mid-flight.
const flakes = [
  [22, 45, 2.4, -0.44],
  [28, 24, 3.4, -1.8],
  [36, 15, 2.5, -1.79],
  [43, 51, 2.9, -0.82],
  [54, 42, 2.2, -1.25],
  [62, 13, 3.6, -2.9],
  [69, 48, 2.5, -0.24],
  [76, 34, 3.2, -1.17],
  [84, 18, 2.4, -2.04],
  [90, 47, 3.5, -2.36],
  [97, 40, 2.1, -0.83],
];

function FallingSnow() {
  const enabled = useSnow();
  return (
    <span
      className="logo-weather"
      aria-hidden
      data-motion={enabled === undefined ? "auto" : enabled ? "on" : "off"}
    >
      {flakes.map(([left, y, period, delay], i) => (
        <span
          className="logo-snow"
          key={left}
          style={{
            left: left + "%",
            transform: "translateY(" + y + "%)",
            animationDuration: period + "s",
            animationDelay: delay + "s",
          }}
        >
          {i % 2 ? <Snowflake className="size-full" strokeWidth={2.5} /> : <span />}
        </span>
      ))}
    </span>
  );
}

export function BrandLogo({ className = "w-36" }: { className?: string }) {
  return (
    <span className={`relative block shrink-0 ${className}`}>
      <img
        src={logo}
        alt="PlayHub"
        width={1405}
        height={330}
        className="block h-auto w-full"
        decoding="async"
      />
      <HolidayTrim />
      <FallingSnow />
    </span>
  );
}

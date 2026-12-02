import { useId, type CSSProperties } from "react";

/*
 * 16 Nov 2026: new design. The picture on the sign-in pages and the home
 * page: researchers and their work circling the AcademicOrbit "A". Drawn in
 * SVG and moved with CSS only (no animation library, about 3 KB): the rings
 * turn slowly, what rides on them stays upright, the stars twinkle. It stands
 * still for people who ask their device for less motion (globals.css).
 *
 * How a ring works: a circle is tilted and flattened into an ellipse by its
 * outer group; inside, a group turns (class orbit-turn) and each rider turns
 * back by the same amount (orbit-turn-back) and undoes the flattening, so it
 * travels along the ellipse without being squashed or tipped over.
 */

const TILT = -18;
const FLAT = 0.36;
// Undoes the ring's flattening and tilt for whatever rides on it.
const UPRIGHT = `scale(1 ${(1 / FLAT).toFixed(4)}) rotate(${-TILT})`;

type Rider =
  | { kind: "person"; at: number; initials: string; fill: string }
  | { kind: "paper"; at: number }
  | { kind: "data"; at: number }
  | { kind: "dot"; at: number; fill: string; size: number };

const RINGS: { radius: number; seconds: number; back: boolean; stroke: string; riders: Rider[] }[] = [
  {
    radius: 112,
    seconds: 26,
    back: false,
    stroke: "rgba(247,165,49,0.55)",
    riders: [{ kind: "dot", at: 35, fill: "#f7a531", size: 7 }],
  },
  {
    radius: 178,
    seconds: 44,
    back: true,
    stroke: "rgba(255,255,255,0.16)",
    riders: [
      { kind: "person", at: 200, initials: "KU", fill: "#ffffff" },
      { kind: "paper", at: 20 },
    ],
  },
  {
    radius: 244,
    seconds: 64,
    back: false,
    stroke: "rgba(255,255,255,0.1)",
    riders: [
      { kind: "person", at: 150, initials: "SA", fill: "#fdf1e0" },
      { kind: "data", at: 300 },
      { kind: "dot", at: 60, fill: "#9bb0ea", size: 5 },
    ],
  },
];

// Fixed positions (no randomness: the server and the browser draw the same).
const STARS = [
  [48, 70, 1.6, 0], [130, 30, 1.2, 1.2], [226, 84, 1.4, 2.1], [340, 40, 1.1, 0.6], [452, 66, 1.7, 1.7],
  [548, 120, 1.2, 2.6], [572, 262, 1.5, 0.3], [540, 420, 1.1, 1.4], [470, 540, 1.6, 2.2], [360, 572, 1.2, 0.9],
  [232, 548, 1.5, 1.9], [110, 520, 1.1, 2.8], [40, 420, 1.6, 0.5], [28, 250, 1.2, 1.6], [96, 170, 1.0, 2.4],
  [500, 200, 1.0, 1.1], [412, 470, 1.0, 0.2], [176, 430, 1.0, 2.0],
];

function RiderShape({ rider }: { rider: Rider }) {
  if (rider.kind === "dot") {
    return <circle r={rider.size} fill={rider.fill} />;
  }
  if (rider.kind === "person") {
    return (
      <>
        <circle r="21" fill={rider.fill} />
        <circle r="21" fill="none" stroke="#f28a1c" strokeWidth="2.5" />
        <text
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="14"
          fontWeight="700"
          fill="#0f1a33"
          fontFamily="var(--font-sans)"
        >
          {rider.initials}
        </text>
      </>
    );
  }
  if (rider.kind === "paper") {
    return (
      <>
        <rect x="-16" y="-20" width="32" height="40" rx="5" fill="#ffffff" />
        <path d="M-9 -9H9M-9 -1H9M-9 7H3" stroke="#1d3fa8" strokeWidth="2.6" strokeLinecap="round" />
      </>
    );
  }
  return (
    <>
      <rect x="-19" y="-19" width="38" height="38" rx="10" fill="#16224a" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
      <ellipse cx="0" cy="-7" rx="9" ry="3.6" stroke="#f7a531" strokeWidth="2.2" fill="none" />
      <path d="M-9 -7V7C-9 9 -5 10.6 0 10.6S9 9 9 7V-7M-9 0C-9 2 -5 3.6 0 3.6S9 2 9 0" stroke="#f7a531" strokeWidth="2.2" fill="none" />
    </>
  );
}

export default function OrbitScene({ className = "" }: { className?: string }) {
  // Two scenes can be on one page (a phone and a desktop version): each gets
  // its own ids for the gradients and the mask.
  const id = useId();
  const glow = `${id}glow`;
  const core = `${id}core`;
  const letter = `${id}letter`;

  return (
    <svg viewBox="0 0 600 600" fill="none" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id={glow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f7a531" stopOpacity="0.5" />
          <stop offset="55%" stopColor="#2f52c4" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#2f52c4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={core} cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#2f52c4" />
          <stop offset="100%" stopColor="#16224a" />
        </radialGradient>
        <mask id={letter} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <path d="M60.6 30.4A29.5 9.6 -14 0 1 3.4 44.6" stroke="#000" strokeWidth="8.6" strokeLinecap="round" />
        </mask>
      </defs>

      {STARS.map(([x, y, size, delay], index) => (
        <circle
          key={index}
          cx={x}
          cy={y}
          r={size}
          fill="#ffffff"
          className="orbit-twinkle"
          style={{ animationDelay: `${delay}s`, "--orbit-time": `${3.5 + (index % 4)}s` } as CSSProperties}
        />
      ))}

      {/* The far half of each ring is drawn first, then the core over it, then
          the near half and the riders: the rings pass behind the core. */}
      <g transform={`translate(300 300) rotate(${TILT}) scale(1 ${FLAT})`}>
        {RINGS.map((ring) => (
          <path
            key={ring.radius}
            d={`M${-ring.radius} 0A${ring.radius} ${ring.radius} 0 0 1 ${ring.radius} 0`}
            stroke={ring.stroke}
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>

      <circle cx="300" cy="300" r="150" fill={`url(#${glow})`} />
      <g className="orbit-float">
        <circle cx="300" cy="300" r="62" fill={`url(#${core})`} stroke="rgba(255,255,255,0.18)" strokeWidth="1.5" />
        <g transform="translate(262 262) scale(1.1875)">
          <path d="M3.4 44.6A29.5 9.6 -14 0 1 60.6 30.4" stroke="#f28a1c" strokeWidth="4.8" strokeLinecap="round" />
          <path d="M26.4 4H37.6L57.5 60H44.2L32 25L19.8 60H6.5Z" fill="#ffffff" mask={`url(#${letter})`} />
          <path d="M60.6 30.4A29.5 9.6 -14 0 1 3.4 44.6" stroke="#f28a1c" strokeWidth="4.8" strokeLinecap="round" />
        </g>
      </g>

      <g transform={`translate(300 300) rotate(${TILT}) scale(1 ${FLAT})`}>
        {RINGS.map((ring) => (
          <path
            key={ring.radius}
            d={`M${ring.radius} 0A${ring.radius} ${ring.radius} 0 0 1 ${-ring.radius} 0`}
            stroke={ring.stroke}
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {RINGS.map((ring) => {
          const turn = ring.back ? "orbit-turn-back" : "orbit-turn";
          const turnBack = ring.back ? "orbit-turn" : "orbit-turn-back";
          const time = { "--orbit-time": `${ring.seconds}s` } as CSSProperties;
          return (
            <g key={`riders-${ring.radius}`} className={turn} style={time}>
              {/* Keeps the turning group's centre on the ring's centre. */}
              <rect x="-300" y="-300" width="600" height="600" />
              {ring.riders.map((rider, index) => (
                <g key={index} transform={`rotate(${rider.at}) translate(${ring.radius} 0) rotate(${-rider.at})`}>
                  <g className={turnBack} style={time}>
                    <g transform={UPRIGHT}>
                      <RiderShape rider={rider} />
                    </g>
                  </g>
                </g>
              ))}
            </g>
          );
        })}
      </g>
    </svg>
  );
}

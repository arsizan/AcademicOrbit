// The AcademicOrbit logo, drawn as SVG (sharp at every size): a navy "A" with an amber orbit ring, and
// the name "AcademicOrbit". The PNG icons (app/icon.png, link previews) are copies of this drawing.

import { useId } from "react";

/** Shape of the "A". */
const LETTER = "M26.4 4H37.6L57.5 60H44.2L32 25L19.8 60H6.5Z";
/** Back half of the orbit ring (behind the A). */
const RING_BACK = "M3.4 44.6A29.5 9.6 -14 0 1 60.6 30.4";
/** Front half of the orbit ring (in front of the A). */
const RING_FRONT = "M60.6 30.4A29.5 9.6 -14 0 1 3.4 44.6";
/** Amber colour of the ring. */
const RING_COLOR = "#f28a1c";

/**
 * The logo mark. size in px; tone = ink (dark) or white (on dark backgrounds); alt = text for
 * screen readers when it is not next to the name.
 */
export default function BrandLogo({
  size,
  className = "",
  alt = "",
  tone = "ink",
}: {
  size: number;
  className?: string;
  eager?: boolean;
  alt?: string;
  tone?: "ink" | "white";
}) {
  const maskId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      className={`flex-shrink-0 ${className}`.trim()}
    >
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <path d={RING_FRONT} stroke="#000" strokeWidth="8.6" strokeLinecap="round" />
        </mask>
      </defs>
      <path d={RING_BACK} stroke={RING_COLOR} strokeWidth="4.8" strokeLinecap="round" />
      <path d={LETTER} fill={tone === "white" ? "#ffffff" : "#0f1a33"} mask={`url(#${maskId})`} />
      <path d={RING_FRONT} stroke={RING_COLOR} strokeWidth="4.8" strokeLinecap="round" />
    </svg>
  );
}

/** The name next to the mark: "Academic" in ink, "Orbit" in the brand colour. */
export function BrandName({
  className = "",
  tone = "ink",
}: {
  className?: string;
  tone?: "ink" | "white";
}) {
  return (
    <span
      className={`font-serif font-semibold tracking-tight ${tone === "white" ? "text-white" : "text-foreground"} ${className}`.trim()}
    >
      Academic<span className={tone === "white" ? "text-orbit-bright" : "text-primary"}>Orbit</span>
    </span>
  );
}

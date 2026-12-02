import { useId } from "react";

/*
 * 16 Nov 2026: new design. The AcademicOrbit mark is drawn here as an SVG (no
 * image request, sharp at every size): a navy "A" whose crossbar is an amber
 * orbit ring passing behind one leg and in front of the other. The PNG copies
 * for browsers and link previews (app/icon.png, app/apple-icon.png,
 * app/favicon.ico, app/opengraph-image.png, public/logos) show the same mark.
 *
 * `alt` stays empty when the name "AcademicOrbit" is written next to the logo,
 * so screen readers do not read the name twice.
 */

const LETTER = "M26.4 4H37.6L57.5 60H44.2L32 25L19.8 60H6.5Z";
const RING_BACK = "M3.4 44.6A29.5 9.6 -14 0 1 60.6 30.4";
const RING_FRONT = "M60.6 30.4A29.5 9.6 -14 0 1 3.4 44.6";
const RING_COLOR = "#f28a1c";

export default function BrandLogo({
  size,
  className = "",
  alt = "",
  tone = "ink",
}: {
  /** Size in CSS pixels (the logo is square). */
  size: number;
  className?: string;
  /** Kept for older callers; an SVG needs no loading hint. */
  eager?: boolean;
  alt?: string;
  /** "white" on dark backgrounds. */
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
        {/* Leaves a thin gap in the letter where the ring passes in front. */}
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

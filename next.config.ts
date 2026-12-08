// Next.js settings: build folder and the security headers sent with every page
// (Content-Security-Policy, HSTS, frame and permission rules).

import type { NextConfig } from "next";

/**
 * Builds the Supabase addresses (https and the realtime wss) from NEXT_PUBLIC_SUPABASE_URL,
 * so the security policy allows the browser to talk to our database and nothing else.
 */
function supabaseOrigins() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
    const socket = `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`;
    return { http: url.origin, socket, secure: url.protocol === "https:" };
  } catch {
    return { http: "", socket: "", secure: true };
  }
}

if (process.env.VERCEL_ENV === "production" && !(process.env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim()) {
  throw new Error(
    "Set NEXT_PUBLIC_CONTACT_EMAIL in Vercel (Settings > Environment Variables): the Privacy Policy and Terms need a contact address.",
  );
}

/** True on `npm run dev`; dev mode needs 'unsafe-eval' for hot reload. */
const isDev = process.env.NODE_ENV !== "production";
const supabase = supabaseOrigins();
/** Video meetings (Workspace > Meetings) are embedded from Jitsi. */
const JITSI = "https://meet.jit.si";
/** Cloudflare Turnstile, the bot check on sign-up and login. */
const TURNSTILE = "https://challenges.cloudflare.com";

/** Which places the browser may load scripts, images, media and frames from. */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} ${TURNSTILE}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${supabase.http} ${supabase.socket}`,
  `media-src 'self' blob: ${supabase.http}`,
  `frame-src 'self' blob: ${JITSI} ${supabase.http} ${TURNSTILE}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(supabase.secure && !isDev ? ["upgrade-insecure-requests"] : []),
]
  .map((directive) => directive.replace(/\s+/g, " ").trim())
  .join("; ");

/** Camera, microphone and screen sharing: only this site (voice messages, recordings) and Jitsi. */
const permissionsPolicy = [
  `camera=(self "${JITSI}")`,
  `microphone=(self "${JITSI}")`,
  `display-capture=(self "${JITSI}")`,
  `fullscreen=(self "${JITSI}")`,
  "geolocation=()",
  "payment=()",
  "usb=()",
].join(", ");

/** All security headers, added to every response by nextConfig.headers() below. */
const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: permissionsPolicy },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

/** The Next.js config: build folder (tests use .next-e2e), no X-Powered-By header, security headers on every path. */
const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

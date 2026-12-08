// The site's own error log: errors in the browser go to the database function report_error(); admins
// read them in /admin. Production only, at most 10 per page load, and nothing personal is sent (tokens,
// emails, ids and ?query parts are blanked out).

import { supabase } from "@/lib/supabase";

/** At most this many reports per page load. */
const MAX_REPORTS_PER_PAGE_LOAD = 10;
/** Reports sent in this page load. */
let sent = 0;
/** Errors already sent (the same error on the same page is sent once). */
const seen = new Set<string>();

/** Messages that say nothing about our code (browser noise, cancelled requests, page changes). */
const IGNORED = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /AbortError/i,
  /aborted a request/i,
  /NEXT_REDIRECT/,
  /NEXT_NOT_FOUND/,
  /ChunkLoadError|Loading chunk [\w-]+ failed/i,
];

/** Errors from browser extensions are ignored. */
const EXTENSION_CODE = /(chrome|moz|safari(-web)?)-extension:\/\//;

/** Ids in paths and messages are replaced by :id. */
const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Blanks out tokens, emails, ids and ?query parts. */
function redact(text: string): string {
  return text
    .replace(/eyJ[\w-]+\.[\w-]+(\.[\w-]*)?/g, "[token]")
    .replace(/[\w.%+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(ID, ":id")
    .replace(/\?[^\s)'":#]+/g, "");
}

/** Message and stack of anything that was thrown. */
function describe(error: unknown): { message: string; stack: string } {
  if (error instanceof Error) {
    return { message: `${error.name}: ${error.message}`, stack: error.stack || "" };
  }
  if (typeof error === "string") return { message: error, stack: "" };
  if (error && typeof error === "object" && "message" in error) {
    return { message: String((error as { message: unknown }).message), stack: "" };
  }
  return { message: `Non-error value thrown: ${Object.prototype.toString.call(error)}`, stack: "" };
}

/**
 * Sends one error (message, short stack, page path, browser). Called by components/ErrorReporter.tsx,
 * app/error.tsx and app/global-error.tsx (options.digest = Next.js's error id).
 */
export function reportError(error: unknown, options: { digest?: string } = {}) {
  try {
    if (typeof window === "undefined" || process.env.NODE_ENV !== "production") return;

    const described = describe(error);
    const text = redact(described.message.slice(0, 2000)).trim();
    const stack = redact(described.stack.slice(0, 6000));
    if (!text || IGNORED.some((pattern) => pattern.test(text))) return;
    if (EXTENSION_CODE.test(stack)) return;

    const path = window.location.pathname.replace(ID, ":id");
    const key = `${text}|${path}`;
    if (seen.has(key) || sent >= MAX_REPORTS_PER_PAGE_LOAD) return;
    seen.add(key);
    sent += 1;

    void supabase
      .rpc("report_error", {
        p_source: "browser",
        p_message: text.slice(0, 300),
        p_stack: stack.slice(0, 2000) || null,
        p_path: path,
        p_digest: options.digest ?? null,
        p_user_agent: navigator.userAgent.slice(0, 300),
      })
      .then(
        () => undefined,
        () => undefined,
      );
  } catch {
  }
}

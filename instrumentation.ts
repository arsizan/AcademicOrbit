// Server error logging: Next.js calls this file when a page, API route or proxy.ts fails on the server.

import type { Instrumentation } from "next";

/**
 * Called by Next.js for every server-side error. Sends a short, safe report (no ids, emails or tokens)
 * to the database function report_error, so it shows up in the Admin page's error log.
 * Args come from Next.js: error = what was thrown, request = the URL/method, context = which route.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || process.env.NODE_ENV !== "production") return;

  try {
    const e = (error && typeof error === "object" ? error : { message: String(error) }) as {
      name?: unknown;
      message?: unknown;
      stack?: unknown;
      digest?: unknown;
    };
    const name = typeof e.name === "string" && e.name ? e.name : "Error";
    const message = typeof e.message === "string" ? e.message : String(error);

    const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
    if (!key.startsWith("sb_")) headers.Authorization = `Bearer ${key}`;

    await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/report_error`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        p_source: "server",
        p_message: `${name}: ${message}`.slice(0, 500),
        p_stack: typeof e.stack === "string" ? e.stack.slice(0, 4000) : null,
        p_path: String(request.path || "").split("?")[0],
        p_digest: typeof e.digest === "string" ? e.digest : null,
        p_user_agent: `${context.routeType} ${context.routePath}`.slice(0, 300),
      }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
  }
};

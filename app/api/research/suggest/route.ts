// API: GET /api/research/suggest?q=... — Google-like suggestions while typing in Discover.
// Called by app/discover/DiscoverClient.tsx. Signed-in members only; a problem just means no suggestions.

import { suggestSearches } from "@/lib/scholar/suggest";
import { checkRateLimit, getUserFromRequest } from "@/lib/serverAuth";

/** Runs on Node.js. */
export const runtime = "nodejs";
/** Never cached. */
export const dynamic = "force-dynamic";

/** Helper: a JSON Response that browsers must not cache. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store", ...headers },
  });
}

/**
 * q = the text typed in the Discover search box (from DiscoverClient). Needs 2+ letters and a signed-in
 * member (getUserFromRequest), then returns suggestSearches(q) from lib/scholar/suggest.ts.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").replace(/^\s+/, "").slice(0, 100);

  if (query.trim().length < 2) return json({ suggestions: [] });

  const user = await getUserFromRequest(request);
  if (!user) return json({ error: "Sign in to search the literature." }, 401);

  const limit = checkRateLimit(user.id, "suggest");
  if (!limit.allowed) {
    return json({ suggestions: [] }, 429, { "Retry-After": String(limit.resetsInSeconds) });
  }

  try {
    return json({ suggestions: await suggestSearches(query) });
  } catch (error) {
    console.error("RESEARCH SUGGEST FAILED:", error);
    return json({ suggestions: [] });
  }
}

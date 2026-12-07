/**
 * GET /api/research/suggest?q=...
 *
 * 7 Dec 2026: suggestions while typing in Discover (lib/scholar/suggest.ts).
 * Signed-in members only, like /api/research. It has its own, larger hourly
 * budget, since every few letters typed ask once; it never uses up the
 * searches themselves. A problem only means an empty list.
 */

import { suggestSearches } from "@/lib/scholar/suggest";
import { checkRateLimit, getUserFromRequest } from "@/lib/serverAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store", ...headers },
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  // Not trimmed at the end: a typed space means "the next word".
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

// API: GET /api/research?q=...&type=...&fromYear=... — paper search for the Discover page (about 250M papers).
// Called by app/discover/DiscoverClient.tsx. Signed-in members only: 20 searches per hour (60 for the result tabs).

import { searchPapers } from "@/lib/scholar";
import { parseCategory } from "@/lib/scholar/categories";
import { checkRateLimit, getUserFromRequest } from "@/lib/serverAuth";

/** Runs on Node.js. */
export const runtime = "nodejs";
/** Never cached. */
export const dynamic = "force-dynamic";

/** Helper: a JSON Response with a status code and extra headers. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/**
 * Paper search. request = the GET from DiscoverClient (q = what was typed, type = the result tab,
 * fromYear = the year filter). Checks the text, sign-in (getUserFromRequest) and the hourly limit
 * (checkRateLimit), then calls searchPapers() from lib/scholar and returns the papers as JSON.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();

  if (!query) {
    return json({ error: "Add a search term to get started." }, 400);
  }

  if (query.length > 300) {
    return json({ error: "That search is too long. Keep it under 300 characters." }, 400);
  }

  const user = await getUserFromRequest(request);
  if (!user) {
    return json({ error: "Sign in to search the literature." }, 401);
  }

  const category = parseCategory(url.searchParams.get("type"));
  const limit = checkRateLimit(user.id, category === "all" ? "search" : "category");
  if (!limit.allowed) {
    return json(
      {
        error:
          category === "all"
            ? `You have used all 20 searches for this hour. Try again in ${Math.ceil(
                limit.resetsInSeconds / 60,
              )} minutes.`
            : `You have opened the result tabs 60 times this hour. Try again in ${Math.ceil(
                limit.resetsInSeconds / 60,
              )} minutes, or use All.`,
      },
      429,
      { "Retry-After": String(limit.resetsInSeconds) },
    );
  }

  const fromYearParam = url.searchParams.get("fromYear");
  const fromYear = fromYearParam ? Number(fromYearParam) : undefined;

  try {
    const result = await searchPapers(query, {
      perPage: 40,
      fromYear: Number.isFinite(fromYear) ? fromYear : undefined,
      openAccessOnly: url.searchParams.get("oa") === "1",
      category,
    });

    return json(result, 200, {
      "X-RateLimit-Remaining": String(limit.remaining),
    });
  } catch (error) {
    console.error("RESEARCH SEARCH FAILED:", error);
    return json(
      { error: "The literature index is not responding. Please try again." },
      502,
    );
  }
}

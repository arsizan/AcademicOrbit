// Semantic Scholar adapter, only to add to OpenAlex results: a one-sentence summary (tldr), influential
// citations and an open PDF link, looked up by DOI. If it fails, the results are shown without them.

import type { Paper } from "./types";

/** Semantic Scholar batch lookup address. */
const BATCH_URL = "https://api.semanticscholar.org/graph/v1/paper/batch";
/** Fields asked for. */
const FIELDS = "externalIds,tldr,influentialCitationCount,openAccessPdf";

/** Optional key (SEMANTIC_SCHOLAR_API_KEY, server only); without it the shared public limit applies. */
const API_KEY = process.env.SEMANTIC_SCHOLAR_API_KEY || "";

/** One answer of the batch lookup. */
type S2Paper = {
  externalIds?: { DOI?: string | null } | null;
  tldr?: { text?: string | null } | null;
  influentialCitationCount?: number | null;
  openAccessPdf?: { url?: string | null } | null;
};

/** Never wait longer than 2 seconds between tries. */
const MAX_BACKOFF_MS = 2000;

/** On 429 (too many requests) waits and tries again: 1 s, then 2 s (or Retry-After, at most 2 s), up to 3 tries. */
async function fetchWithBackoff(
  url: string,
  init: RequestInit,
  attempts = 3,
): Promise<Response> {
  let delayMs = 1000;

  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, init);
    if (response.status !== 429 || attempt >= attempts) return response;

    const retryAfter = Number(response.headers.get("retry-after"));
    const waitMs = Math.min(
      Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : delayMs,
      MAX_BACKOFF_MS,
    );

    await sleep(waitMs, init.signal);
    if (init.signal?.aborted) return response;

    delayMs *= 2;
  }
}

/** A wait that ends early when the caller gives up. */
function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();

    const timer = setTimeout(done, ms);

    function done() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    }

    signal?.addEventListener("abort", done);
  });
}

/** Adds summaries and numbers to the papers that have a DOI. Called by searchPapers. */
export async function enrichWithSemanticScholar(
  papers: Paper[],
): Promise<{ papers: Paper[]; ok: boolean; note?: string }> {
  const withDoi = papers.filter((paper) => paper.doi);
  if (withDoi.length === 0) {
    return { papers, ok: true, note: "no DOIs to enrich" };
  }

  const ids = withDoi.slice(0, 100).map((paper) => `DOI:${paper.doi}`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (API_KEY) headers["x-api-key"] = API_KEY;

    const response = await fetchWithBackoff(`${BATCH_URL}?fields=${FIELDS}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ids }),
      signal: controller.signal,
      next: { revalidate: 60 * 60 * 24 },
    });

    if (!response.ok) {
      return {
        papers,
        ok: false,
        note: `Semantic Scholar returned ${response.status}${
          response.status === 429 ? " (rate limited — request a free API key)" : ""
        }`,
      };
    }

    const results = (await response.json()) as (S2Paper | null)[];
    if (!Array.isArray(results)) {
      return { papers, ok: false, note: "unexpected Semantic Scholar response" };
    }

    const byDoi = new Map<string, S2Paper>();
    results.forEach((result, index) => {
      if (!result) return;
      const doi = withDoi[index]?.doi;
      if (doi) byDoi.set(doi.toLowerCase(), result);
    });

    const enriched = papers.map((paper) => {
      const match = paper.doi ? byDoi.get(paper.doi.toLowerCase()) : undefined;
      if (!match) return paper;

      return {
        ...paper,
        tldr: match.tldr?.text || paper.tldr,
        influentialCitationCount:
          typeof match.influentialCitationCount === "number"
            ? match.influentialCitationCount
            : paper.influentialCitationCount,
        pdfUrl: paper.pdfUrl || match.openAccessPdf?.url || null,
      };
    });

    return { papers: enriched, ok: true };
  } catch (error) {
    return {
      papers,
      ok: false,
      note:
        error instanceof Error && error.name === "AbortError"
          ? "Semantic Scholar timed out"
          : "Semantic Scholar unreachable",
    };
  } finally {
    clearTimeout(timer);
  }
}

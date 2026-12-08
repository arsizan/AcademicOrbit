// Paper search used by Discover (/api/research) and the AI assistant: OpenAlex finds the papers, then
// journal numbers and Semantic Scholar summaries are added, then the list is ordered. No AI here.

import { fetchJournalMetrics, searchWorks } from "./openalex";
import { enrichWithSemanticScholar } from "./semanticScholar";
import type { Paper, SearchResult } from "./types";
import type { DiscoverCategory } from "./categories";

export type { Paper, SearchResult } from "./types";

/** How many results, from which year, open access only, which tab. */
export type SearchOptions = {
  perPage?: number;
  fromYear?: number;
  openAccessOnly?: boolean;
  category?: DiscoverCategory;
};

/** How results are ordered: OpenAlex relevance 55%, citations 25%, recency 15%, open access 5%. */
const WEIGHTS = {
  openAlexRank: 0.55,
  citations: 0.25,
  recency: 0.15,
  openAccess: 0.05,
} as const;

/** Orders the papers with WEIGHTS. */
function scorePapers(papers: Paper[]): Paper[] {
  const currentYear = new Date().getFullYear();
  const maxCitations = Math.max(...papers.map((p) => p.citationCount), 1);

  return [...papers]
    .map((paper, index) => {
      const rankScore = 1 - index / Math.max(papers.length, 1);

      const citationScore =
        Math.log10(paper.citationCount + 1) / Math.log10(maxCitations + 1);

      const age = paper.year ? currentYear - paper.year : 30;
      const recencyScore = Math.max(0, 1 - age / 20);

      const score =
        WEIGHTS.openAlexRank * rankScore +
        WEIGHTS.citations * citationScore +
        WEIGHTS.recency * recencyScore +
        WEIGHTS.openAccess * (paper.isOpenAccess ? 1 : 0);

      return { paper, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.paper);
}

/** The extra step (journal numbers + summaries) may take at most 10 seconds in total. */
const ENRICHMENT_CEILING_MS = 10000;

/** Waits for work at most ms, else uses fallback (the work is not cancelled). */
function withCeiling<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);

    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** Searches papers for query. Called by app/api/research/route.ts (Discover) and app/api/assistant/route.ts. */
export async function searchPapers(
  query: string,
  options: SearchOptions = {},
): Promise<SearchResult> {
  const startedAt = Date.now();
  const notes: string[] = [];

  const trimmed = query.trim();
  if (!trimmed) {
    return {
      query: "",
      totalFound: 0,
      papers: [],
      diagnostics: {
        openAlexOk: true,
        journalMetricsOk: true,
        semanticScholarOk: true,
        tookMs: 0,
        notes: ["empty query"],
      },
    };
  }

  const category = options.category ?? "all";
  // 1. Find the papers on OpenAlex (40 by default).
  const { papers: found, totalFound } = await searchWorks(trimmed, {
    perPage: options.perPage ?? 40,
    fromYear: options.fromYear,
    openAccessOnly: options.openAccessOnly,
    category,
  });

  if (found.length === 0) {
    return {
      query: trimmed,
      category,
      totalFound,
      papers: [],
      diagnostics: {
        openAlexOk: true,
        journalMetricsOk: true,
        semanticScholarOk: true,
        tookMs: Date.now() - startedAt,
        notes: ["no matches"],
      },
    };
  }

  // 2. Journal numbers (OpenAlex sources) and Semantic Scholar summaries, at the same time, at most 10 seconds.
  const sourceIds = found
    .map((paper) => paper.journal?.openalexSourceId)
    .filter((id): id is string => Boolean(id));

  const [metricsResult, s2Result] = await withCeiling(
    Promise.allSettled([
      fetchJournalMetrics(sourceIds),
      enrichWithSemanticScholar(found),
    ]),
    ENRICHMENT_CEILING_MS,
    [
      { status: "rejected", reason: new Error("enrichment timed out") },
      { status: "rejected", reason: new Error("enrichment timed out") },
    ],
  );

  let papers = found;
  let journalMetricsOk = true;
  let semanticScholarOk = true;

  // 3. Use what arrived; a part that failed is only noted, the papers are still shown.
  if (s2Result.status === "fulfilled") {
    papers = s2Result.value.papers;
    semanticScholarOk = s2Result.value.ok;
    if (s2Result.value.note) notes.push(s2Result.value.note);
  } else {
    semanticScholarOk = false;
    notes.push("Semantic Scholar enrichment failed");
  }

  if (metricsResult.status === "fulfilled") {
    const metrics = metricsResult.value;
    papers = papers.map((paper) => {
      const sourceId = paper.journal?.openalexSourceId;
      const extra = sourceId ? metrics.get(sourceId) : undefined;
      if (!paper.journal || !extra) return paper;
      return { ...paper, journal: { ...paper.journal, ...extra } };
    });
  } else {
    journalMetricsOk = false;
    notes.push("journal metrics unavailable — titles and citations still shown");
  }

  return {
    query: trimmed,
    category,
    totalFound,
    papers: scorePapers(papers),
    diagnostics: {
      openAlexOk: true,
      journalMetricsOk,
      semanticScholarOk,
      tookMs: Date.now() - startedAt,
      notes,
    },
  };
}

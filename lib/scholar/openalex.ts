// OpenAlex adapter (250M+ scholarly works, free, no API key). OPENALEX_MAILTO puts us in the "polite
// pool" (steadier answers).

import type { JournalMetrics, Paper, PaperAuthor } from "./types";
import { categoryFilters, type DiscoverCategory } from "./categories";

/** OpenAlex API address. */
const BASE = "https://api.openalex.org";
/** Contact email sent with every request (OPENALEX_MAILTO). */
const MAILTO = process.env.OPENALEX_MAILTO || "";

/** OpenAlex ids come as full URLs; the short form is kept ("W123"). */
function shortId(url: string | null | undefined): string | null {
  if (!url) return null;
  const parts = url.split("/");
  return parts[parts.length - 1] || null;
}

/** Adds the contact email to a request address. */
function withMailto(url: URL): URL {
  if (MAILTO) url.searchParams.set("mailto", MAILTO);
  return url;
}

/** An OpenAlex error with its HTTP status. */
export class OpenAlexError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "OpenAlexError";
    this.status = status;
  }
}

/** Filler words removed from a question before searching ("what are the main ..."). */
const SEARCH_STOPWORDS = new Set([
  "a", "about", "all", "also", "am", "an", "and", "any", "are", "as", "at",
  "be", "been", "being", "between", "both", "but", "by", "can", "could", "did",
  "do", "does", "doing", "done", "each", "for", "from", "get", "give", "had",
  "has", "have", "her", "his", "how", "i", "if", "in", "into", "is", "it",
  "its", "just", "let", "like", "main", "many", "may", "me", "might", "more",
  "most", "much", "must", "my", "need", "of", "on", "or", "other", "our",
  "out", "over", "please", "recent", "should", "show", "so", "some", "such",
  "tell", "than", "that", "the", "their", "them", "then", "there", "these",
  "they", "this", "those", "to", "up", "us", "use", "used", "using", "very",
  "want", "was", "we", "were", "what", "when", "where", "which", "while",
  "who", "why", "will", "with", "work", "would", "you", "your",
]);

/** A question turned into search words (lower case, no punctuation, no filler words). */
export function toOpenAlexQuery(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";

  const kept = cleaned
    .split(" ")
    .filter((word) => word.length > 1 && !SEARCH_STOPWORDS.has(word))
    .slice(0, 12);

  return kept.length > 0 ? kept.join(" ") : cleaned;
}

/** Errors worth one more try (busy / timeout); 400 is not. */
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

/** Waits ms milliseconds. */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** At most 2 tries (the whole request must finish within Vercel's time limit). */
const MAX_ATTEMPTS = 2;

/** GET with a timeout (8 s) and one retry for busy errors. */
async function getJson(url: URL, timeoutMs = 8000): Promise<unknown> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(withMailto(url).toString(), {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": MAILTO
            ? `AcademicOrbit/1.0 (mailto:${MAILTO})`
            : "AcademicOrbit/1.0",
        },
        next: { revalidate: 60 * 60 * 24 },
      });

      if (response.ok) return await response.json();

      if (!RETRYABLE_STATUS.has(response.status) || attempt === MAX_ATTEMPTS) {
        throw new OpenAlexError(
          `OpenAlex ${response.status} for ${url.pathname}`,
          response.status,
        );
      }

      const retryAfter = Number(response.headers.get("retry-after"));
      const waitMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 3000)
          : 800;

      console.warn(
        `OPENALEX ${response.status} for ${url.pathname} — retrying in ${waitMs}ms`,
      );
      await sleep(waitMs);
    } catch (error) {
      if (error instanceof OpenAlexError) throw error;

      lastError = error;
      if (attempt === MAX_ATTEMPTS) break;

      const aborted = error instanceof Error && error.name === "AbortError";
      console.warn(
        `OPENALEX ${aborted ? "timed out" : "network error"} for ${url.pathname} — retrying`,
      );
      await sleep(800);
    } finally {
      clearTimeout(timer);
    }
  }

  const aborted = lastError instanceof Error && lastError.name === "AbortError";
  throw new OpenAlexError(
    `OpenAlex ${aborted ? "timed out" : "unreachable"} for ${url.pathname}`,
    aborted ? 504 : 502,
  );
}

/** OpenAlex sends abstracts as word -> positions; this rebuilds the text. */
export function rebuildAbstract(
  invertedIndex: Record<string, number[]> | null | undefined,
): string | null {
  if (!invertedIndex) return null;

  const slots: string[] = [];

  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const position of positions) {
      if (typeof position === "number" && position >= 0) {
        slots[position] = word;
      }
    }
  }

  const text = slots.join(" ").replace(/\s+/g, " ").trim();
  return text.length > 0 ? text : null;
}

/** A journal reference in a work. */
type OpenAlexSourceRef = {
  id?: string;
  display_name?: string;
  type?: string | null;
  issn_l?: string | null;
  host_organization_name?: string | null;
  is_oa?: boolean;
  is_in_doaj?: boolean;
};

/** Where a work is published / available. */
type OpenAlexLocation = {
  source?: OpenAlexSourceRef | null;
  pdf_url?: string | null;
  landing_page_url?: string | null;
};

/** An author of a work. */
type OpenAlexAuthorship = {
  author?: { id?: string; display_name?: string; orcid?: string | null };
  institutions?: { display_name?: string }[];
};

/** A work as OpenAlex sends it (only the fields we read). */
type OpenAlexWork = {
  id?: string;
  doi?: string | null;
  title?: string | null;
  display_name?: string | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  publication_year?: number;
  publication_date?: string | null;
  type?: string | null;
  authorships?: OpenAlexAuthorship[];
  primary_location?: OpenAlexLocation | null;
  best_oa_location?: OpenAlexLocation | null;
  open_access?: { is_oa?: boolean };
  cited_by_count?: number;
  topics?: { display_name?: string }[];
};

/** A journal as OpenAlex sends it. */
type OpenAlexSource = OpenAlexSourceRef & {
  summary_stats?: {
    "2yr_mean_citedness"?: number;
    h_index?: number;
    i10_index?: number;
  };
};

/** A page of results. */
type OpenAlexList<T> = { results?: T[]; meta?: { count?: number } };

/** Up to 25 authors of a work in our shape. */
function normaliseAuthors(work: OpenAlexWork): PaperAuthor[] {
  const authorships = Array.isArray(work.authorships) ? work.authorships : [];

  return authorships.slice(0, 25).map((authorship): PaperAuthor => ({
    name: authorship?.author?.display_name || "Unknown author",
    openalexId: shortId(authorship?.author?.id),
    orcid: authorship?.author?.orcid || null,
    institution: authorship?.institutions?.[0]?.display_name || null,
  }));
}

/** One OpenAlex work in our Paper shape (title, authors, year, journal, citations, links, abstract). */
function normaliseWork(work: OpenAlexWork): Paper {
  const primary: OpenAlexLocation = work.primary_location || {};
  const source: OpenAlexSourceRef = primary.source || {};
  const bestOa: OpenAlexLocation = work.best_oa_location || {};

  return {
    id: shortId(work.id) || "",
    doi: work.doi ? String(work.doi).replace(/^https?:\/\/doi\.org\//, "") : null,
    title: work.title || work.display_name || "Untitled",
    abstract: rebuildAbstract(work.abstract_inverted_index),
    tldr: null,
    year: typeof work.publication_year === "number" ? work.publication_year : null,
    publicationDate: work.publication_date || null,
    type: work.type || null,
    venueType: source.type || null,
    authors: normaliseAuthors(work),
    journal: source.display_name
      ? {
          name: source.display_name,
          openalexSourceId: shortId(source.id),
          issnL: source.issn_l || null,
          publisher: source.host_organization_name || null,
          twoYearMeanCitedness: null,
          hIndex: null,
          i10Index: null,
          isOpenAccess: Boolean(source.is_oa),
          isInDoaj: Boolean(source.is_in_doaj),
        }
      : null,
    citationCount:
      typeof work.cited_by_count === "number" ? work.cited_by_count : 0,
    influentialCitationCount: null,
    isOpenAccess: Boolean(work.open_access?.is_oa),
    pdfUrl: bestOa.pdf_url || null,
    landingPageUrl:
      bestOa.landing_page_url ||
      primary.landing_page_url ||
      (work.doi ? String(work.doi) : null),
    topics: Array.isArray(work.topics)
      ? work.topics
          .slice(0, 4)
          .map((topic) => topic?.display_name)
          .filter((name): name is string => Boolean(name))
      : [],
  };
}

/** Results per page, from year, open access only, tab. */
export type OpenAlexSearchOptions = {
  perPage?: number;
  fromYear?: number;
  openAccessOnly?: boolean;
  category?: DiscoverCategory;
};

/** Searches OpenAlex works for query with the tab's filters. Called by searchPapers. */
export async function searchWorks(
  query: string,
  options: OpenAlexSearchOptions = {},
): Promise<{ papers: Paper[]; totalFound: number }> {
  const { perPage = 40, fromYear, openAccessOnly, category = "all" } = options;

  const primary = toOpenAlexQuery(query);
  if (!primary) return { papers: [], totalFound: 0 };

  const attempts = [primary];
  const narrowed = primary.split(" ").slice(0, 5).join(" ");
  if (narrowed !== primary) attempts.push(narrowed);

  let lastError: unknown;

  for (const term of attempts) {
    const url = new URL(`${BASE}/works`);
    url.searchParams.set("search", term);
    url.searchParams.set("per-page", String(Math.min(perPage, 200)));
    url.searchParams.set("sort", "relevance_score:desc");

    const filters: string[] = categoryFilters(category);
    if (fromYear) filters.push(`from_publication_date:${fromYear}-01-01`);
    if (openAccessOnly) filters.push("is_oa:true");
    url.searchParams.set("filter", filters.join(","));

    try {
      const raw = (await getJson(url)) as OpenAlexList<OpenAlexWork>;
      const results = Array.isArray(raw?.results) ? raw.results : [];

      return {
        papers: results.map(normaliseWork).filter((paper) => paper.id !== ""),
        totalFound: typeof raw?.meta?.count === "number" ? raw.meta.count : 0,
      };
    } catch (error) {
      lastError = error;

      if (!(error instanceof OpenAlexError) || error.status !== 400) throw error;

      console.warn(`OPENALEX 400 for a search of ${term.length} characters — retrying narrower`);
    }
  }

  throw lastError;
}

/**
 * Journal numbers (2-year citedness, h-index, i10, open access, DOAJ) for all journals of the results
 * in one request; an empty map on failure.
 */
export async function fetchJournalMetrics(
  sourceIds: string[],
): Promise<Map<string, Partial<JournalMetrics>>> {
  const metrics = new Map<string, Partial<JournalMetrics>>();
  const unique = Array.from(new Set(sourceIds.filter(Boolean)));
  if (unique.length === 0) return metrics;

  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    const url = new URL(`${BASE}/sources`);
    url.searchParams.set("filter", `ids.openalex:${batch.join("|")}`);
    url.searchParams.set("per-page", String(batch.length));

    const raw = (await getJson(url)) as OpenAlexList<OpenAlexSource>;
    const results = Array.isArray(raw?.results) ? raw.results : [];

    for (const source of results) {
      const id = shortId(source?.id);
      if (!id) continue;

      const stats = source.summary_stats || {};
      metrics.set(id, {
        name: source.display_name || undefined,
        issnL: source.issn_l || null,
        publisher: source.host_organization_name || null,
        twoYearMeanCitedness:
          typeof stats["2yr_mean_citedness"] === "number"
            ? Number(stats["2yr_mean_citedness"].toFixed(2))
            : null,
        openalexSourceId: id,
        hIndex: typeof stats.h_index === "number" ? stats.h_index : null,
        i10Index: typeof stats.i10_index === "number" ? stats.i10_index : null,
        isOpenAccess: Boolean(source.is_oa),
        isInDoaj: Boolean(source.is_in_doaj),
      });
    }
  }

  return metrics;
}

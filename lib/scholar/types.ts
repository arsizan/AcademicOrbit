// Shapes of the paper search (our own shapes; OpenAlex / Semantic Scholar replies are turned into these).

import type { DiscoverCategory } from "./categories";

/** An author of a paper. */
export type PaperAuthor = {
  name: string;
  openalexId: string | null;
  orcid: string | null;
  institution: string | null;
};

/** Journal facts and numbers (publisher, 2-year citedness, h-index, i10, open access). */
export type JournalMetrics = {
  name: string;
  openalexSourceId: string | null;
  issnL: string | null;
  publisher: string | null;
  twoYearMeanCitedness: number | null;
  hIndex: number | null;
  i10Index: number | null;
  isOpenAccess: boolean;
  isInDoaj: boolean;
};

/** One paper as Discover and the assistant show it. */
export type Paper = {
  id: string;
  doi: string | null;
  title: string;
  abstract: string | null;
  tldr: string | null;
  year: number | null;
  publicationDate: string | null;
  type: string | null;
  venueType: string | null;
  authors: PaperAuthor[];
  journal: JournalMetrics | null;
  citationCount: number;
  influentialCitationCount: number | null;
  isOpenAccess: boolean;
  pdfUrl: string | null;
  landingPageUrl: string | null;
  topics: string[];
};

/** A search: the papers, how many exist, and what worked (diagnostics). */
export type SearchResult = {
  query: string;
  category?: DiscoverCategory;
  totalFound: number;
  papers: Paper[];
  diagnostics: {
    openAlexOk: boolean;
    journalMetricsOk: boolean;
    semanticScholarOk: boolean;
    tookMs: number;
    notes: string[];
  };
};

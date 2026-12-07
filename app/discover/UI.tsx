"use client";

// 7 Dec 2026: useId, useState (the suggestion list), Link (the result tabs)
import { useId, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import AppNav from "@/components/AppNav";
// 9 Nov 2026: AcademicOrbit rename
import AppSkeleton from "@/components/AppSkeleton";
import {
  Search,
  ExternalLink,
  FileText,
  Quote,
  TrendingUp,
  Unlock,
  Lock,
  Sparkles,
  AlertCircle,
  BookOpen,
  // 7 Dec 2026: recent searches in the suggestion list
  Clock,
} from "lucide-react";
import type { Paper, SearchResult } from "@/lib/scholar/types";
// 7 Dec 2026: the result tabs and the label on each result
import { DISCOVER_CATEGORIES, paperKindLabel, type DiscoverCategory } from "@/lib/scholar/categories";
// 7 Dec 2026: Research Runbook: keep a result with a workspace's seed papers
import AddToWorkspace from "./AddToWorkspace";

/** 7 Dec 2026: one line of the list under the search box. */
export type Suggestion = { text: string; kind: "recent" | "suggestion" };

type DiscoverUIProps = {
  checkingAuth: boolean;
  query: string;
  searching: boolean;
  result: SearchResult | null;
  errorMessage: string;
  // 7 Dec 2026: setQuery was replaced by onQueryInput (it also asks for suggestions)
  handleSubmit: () => void;
  handleExampleSearch: (term: string) => void;
  // 7 Dec 2026: suggestions while typing, and the result tabs
  suggestions: Suggestion[];
  onQueryInput: (text: string) => void;
  onPickSuggestion: (text: string) => void;
  /** The search the shown results are for (the address), "" before any. */
  activeQuery: string;
  category: DiscoverCategory;
  categoryHref: (category: DiscoverCategory) => string;
};

const EXAMPLE_SEARCHES = [
  "federated learning for medical imaging",
  "rice leaf disease detection CNN",
  "low-cost IoT air quality monitoring",
  "Bangla natural language processing",
];

function formatAuthors(authors: Paper["authors"]) {
  if (authors.length === 0) return "Unknown authors";
  const names = authors.slice(0, 3).map((a) => a.name);
  if (authors.length > 3) names.push(`+${authors.length - 3} more`);
  return names.join(", ");
}

function compactNumber(value: number) {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(value);
}

function MetricChip({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Quote;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <span
      title={hint}
      className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-xs text-muted-foreground"
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="font-semibold text-foreground tabular-nums">{value}</span>
      <span>{label}</span>
    </span>
  );
}

function PaperCard({ paper }: { paper: Paper }) {
  const journal = paper.journal;

  return (
    <article className="rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
      {/* 7 Dec 2026: what kind of work it is (Journal article, Conference paper, ...) */}
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {paperKindLabel(paper.type, paper.venueType ?? null)}
      </p>
      <div className="flex items-start justify-between gap-4">
        <h3 className="text-base font-semibold leading-snug text-foreground">
          {paper.landingPageUrl ? (
            <a
              href={paper.landingPageUrl}
              target="_blank"
              rel="noreferrer"
              className="hover:text-primary hover:underline"
            >
              {paper.title}
            </a>
          ) : (
            paper.title
          )}
        </h3>

        {paper.isOpenAccess ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
            <Unlock className="h-3 w-3" aria-hidden="true" /> Open
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-muted px-2 py-1 text-[11px] font-semibold text-muted-foreground">
            <Lock className="h-3 w-3" aria-hidden="true" /> Paywalled
          </span>
        )}
      </div>

      <p className="mt-2 text-sm text-muted-foreground">
        {formatAuthors(paper.authors)}
        {paper.authors[0]?.institution ? ` · ${paper.authors[0].institution}` : ""}
      </p>

      <p className="mt-1 text-sm text-muted-foreground">
        {journal?.name || "Unknown venue"}
        {paper.year ? ` · ${paper.year}` : ""}
      </p>

      {paper.tldr && (
        <p className="mt-3 rounded-xl border-l-2 border-primary bg-muted/60 px-3 py-2 text-sm leading-6 text-foreground">
          <Sparkles
            className="mr-1.5 inline h-3.5 w-3.5 text-primary"
            aria-hidden="true"
          />
          {paper.tldr}
        </p>
      )}

      {!paper.tldr && paper.abstract && (
        <p className="mt-3 line-clamp-3 text-sm leading-6 text-muted-foreground">
          {paper.abstract}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <MetricChip
          icon={Quote}
          label="citations"
          value={compactNumber(paper.citationCount)}
          hint="Total citations recorded by OpenAlex"
        />

        {paper.influentialCitationCount !== null && (
          <MetricChip
            icon={TrendingUp}
            label="influential"
            value={compactNumber(paper.influentialCitationCount)}
            hint="Citations where the citing paper builds on this one (Semantic Scholar)"
          />
        )}

        {journal?.twoYearMeanCitedness !== null &&
          journal?.twoYearMeanCitedness !== undefined && (
            <MetricChip
              icon={BookOpen}
              label="journal impact"
              value={journal.twoYearMeanCitedness.toFixed(2)}
              hint="OpenAlex 2-year mean citedness — the open equivalent of Impact Factor. Not the licensed Clarivate JIF."
            />
          )}

        {journal?.hIndex !== null && journal?.hIndex !== undefined && (
          <MetricChip
            icon={FileText}
            label="journal h-index"
            value={compactNumber(journal.hIndex)}
            hint="h-index of the journal, from OpenAlex"
          />
        )}
      </div>

      {paper.topics.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {paper.topics.map((topic) => (
            <span
              key={topic}
              className="rounded-lg bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground"
            >
              {topic}
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {paper.pdfUrl && (
          <a
            href={paper.pdfUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" /> Read PDF
          </a>
        )}

        {paper.doi && (
          <a
            href={`https://doi.org/${paper.doi}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> DOI
          </a>
        )}

        {/* 7 Dec 2026: Research Runbook */}
        <AddToWorkspace paper={paper} />
      </div>
    </article>
  );
}

/*
 * 7 Dec 2026: suggestions while typing, like Google's. The list opens under
 * the box; Up and Down move through it, Enter searches the highlighted line
 * (or what was typed), Escape closes it. A click on a line searches it.
 * Recent searches have a clock; the part not typed yet is in bold.
 */
function SuggestionText({ text, typed }: { text: string; typed: string }) {
  const start = typed.trim().toLowerCase();
  if (start && text.toLowerCase().startsWith(start)) {
    return (
      <>
        <span>{text.slice(0, start.length)}</span>
        <span className="font-semibold">{text.slice(start.length)}</span>
      </>
    );
  }
  return <span>{text}</span>;
}

function SearchBox({
  query,
  searching,
  suggestions,
  onQueryInput,
  onPickSuggestion,
  handleSubmit,
}: {
  query: string;
  searching: boolean;
  suggestions: Suggestion[];
  onQueryInput: (text: string) => void;
  onPickSuggestion: (text: string) => void;
  handleSubmit: () => void;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const showList = open && suggestions.length > 0;
  const activeIndex = active < suggestions.length ? active : -1;

  const pick = (text: string) => {
    setOpen(false);
    setActive(-1);
    onPickSuggestion(text);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (suggestions.length === 0) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => {
        const from = current < suggestions.length ? current : -1;
        const next = from + step;
        if (next < -1) return suggestions.length - 1;
        if (next >= suggestions.length) return -1;
        return next;
      });
    } else if (event.key === "Enter" && showList && activeIndex >= 0) {
      event.preventDefault();
      pick(suggestions[activeIndex].text);
    } else if (event.key === "Escape" && showList) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <form
      role="search"
      // Named, so it is told apart from the search in the top bar.
      aria-label="Research literature"
      className="mt-6 flex flex-col gap-2 sm:flex-row"
      onSubmit={(event) => {
        event.preventDefault();
        setOpen(false);
        setActive(-1);
        handleSubmit();
      }}
    >
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <label htmlFor="discover-query" className="sr-only">
          Search the research literature
        </label>
        <input
          id="discover-query"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setOpen(true);
            setActive(-1);
            onQueryInput(event.target.value);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
          placeholder="e.g. federated learning for medical imaging"
          className={`w-full border border-border bg-card py-3 pl-10 pr-4 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary ${
            showList ? "rounded-t-xl" : "rounded-xl"
          }`}
        />
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          hidden={!showList}
          className="absolute inset-x-0 top-full z-30 -mt-px overflow-hidden rounded-b-xl border border-primary bg-card py-1.5 shadow-lg"
        >
          {suggestions.map((item, index) => (
            <li
              key={`${item.kind}-${item.text}`}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              // Before the box loses focus, so the click is not lost.
              onMouseDown={(event) => {
                event.preventDefault();
                pick(item.text);
              }}
              onMouseEnter={() => setActive(index)}
              className={`flex cursor-pointer items-center gap-3 px-3.5 py-2 text-sm text-foreground ${
                index === activeIndex ? "bg-muted" : ""
              }`}
            >
              {item.kind === "recent" ? (
                <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="min-w-0 truncate">
                <SuggestionText text={item.text} typed={query} />
              </span>
              {item.kind === "recent" && <span className="sr-only">(recent search)</span>}
            </li>
          ))}
        </ul>
      </div>

      <button
        type="submit"
        disabled={searching || !query.trim()}
        className="rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {searching ? "Searching…" : "Search"}
      </button>
    </form>
  );
}

/* 7 Dec 2026: the result tabs under the box, like Google's (All first). */
function CategoryTabs({
  category,
  categoryHref,
}: {
  category: DiscoverCategory;
  categoryHref: (category: DiscoverCategory) => string;
}) {
  return (
    <nav aria-label="Kinds of work" className="-mx-4 mt-5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className="flex min-w-max gap-1 border-b border-border">
        {DISCOVER_CATEGORIES.map((item) => {
          const current = item.id === category;
          return (
            <li key={item.id}>
              <Link
                href={categoryHref(item.id)}
                aria-current={current ? "page" : undefined}
                scroll={false}
                className={`relative block whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors ${
                  current ? "text-primary" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-2 -bottom-px h-[3px] rounded-t-full ${current ? "bg-primary" : "bg-transparent"}`}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function DiscoverUI({
  checkingAuth,
  query,
  searching,
  result,
  errorMessage,
  handleSubmit,
  handleExampleSearch,
  // 7 Dec 2026
  suggestions,
  onQueryInput,
  onPickSuggestion,
  activeQuery,
  category,
  categoryHref,
}: DiscoverUIProps) {
  if (checkingAuth) {
    // 9 Nov 2026: AcademicOrbit rename
    return <AppSkeleton activePage="search" variant="generic" />;
  }

  const degraded =
    result &&
    (!result.diagnostics.journalMetricsOk || !result.diagnostics.semanticScholarOk);

  return (
    <main className="min-h-screen bg-background">
      <AppNav activePage="search" />

      <div className="mx-auto max-w-4xl px-4 py-8">
        <header>
          <h1 className="text-2xl font-bold text-foreground">Discover research</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Search 250 million published works. Every result carries its citations,
            journal metrics and a free PDF link where one exists.
          </p>
        </header>

        {/* 7 Dec 2026: the box with suggestions while typing */}
        <SearchBox
          query={query}
          searching={searching}
          suggestions={suggestions}
          onQueryInput={onQueryInput}
          onPickSuggestion={onPickSuggestion}
          handleSubmit={handleSubmit}
        />

        {/* 7 Dec 2026: the result tabs, once something was searched */}
        {activeQuery && <CategoryTabs category={category} categoryHref={categoryHref} />}

        {errorMessage && (
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {errorMessage}
          </p>
        )}

        {!result && !searching && !errorMessage && (
          <section className="mt-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Try one of these
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {EXAMPLE_SEARCHES.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => handleExampleSearch(term)}
                  className="rounded-xl border border-border bg-card px-3.5 py-2 text-sm text-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  {term}
                </button>
              ))}
            </div>
          </section>
        )}

        {searching && (
          <p className="mt-8 text-sm text-muted-foreground">
            Searching OpenAlex and Semantic Scholar…
          </p>
        )}

        {result && !searching && (
          <section className="mt-8" aria-labelledby="discover-results-heading">
            {/* 7 Dec 2026: a heading for the results (the papers' titles are h3) */}
            <h2 id="discover-results-heading" className="sr-only">
              Results
            </h2>
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
              <p className="text-sm text-muted-foreground">
                <span className="font-semibold text-foreground tabular-nums">
                  {result.totalFound.toLocaleString()}
                </span>{" "}
                works match. Showing the {result.papers.length} most relevant.
              </p>
              <p className="font-mono text-xs text-muted-foreground tabular-nums">
                {result.diagnostics.tookMs} ms
              </p>
            </div>

            {degraded && (
              <p className="mt-4 rounded-xl border border-border bg-muted px-4 py-3 text-xs text-muted-foreground">
                Some enrichment was unavailable for this search
                {result.diagnostics.notes.length > 0
                  ? `: ${result.diagnostics.notes.join("; ")}`
                  : "."}{" "}
                Titles, citations and links are unaffected.
              </p>
            )}

            {result.papers.length === 0 ? (
              <p className="mt-8 text-sm text-muted-foreground">
                No papers matched that search. Try broader terms, or fewer of them.
              </p>
            ) : (
              <div className="mt-5 flex flex-col gap-4">
                {result.papers.map((paper) => (
                  <PaperCard key={paper.id} paper={paper} />
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}

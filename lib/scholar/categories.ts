/**
 * 7 Dec 2026: the kinds of work Discover can show on their own, as tabs under
 * the search box (All, Journal articles, Conference papers, ...), like the
 * tabs under a Google search.
 *
 * Each tab is a filter on OpenAlex, so it searches all 250M works of that kind
 * rather than sorting the 40 shown in "All". Used by the server (the filters)
 * and by the page (the tabs and the label on each result), so it imports
 * nothing.
 *
 * OpenAlex: a work's `type` (article, book, book-chapter, preprint, review,
 * dissertation, dataset, ...) and the `type` of the place it was published
 * (journal, conference, repository, ...). A conference paper is a work whose
 * primary source is a conference.
 */

export type DiscoverCategory =
  | "all"
  | "journal"
  | "conference"
  | "book"
  | "preprint"
  | "review"
  | "thesis"
  | "dataset"
  | "other";

export const DISCOVER_CATEGORIES: { id: DiscoverCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "journal", label: "Journal articles" },
  { id: "conference", label: "Conference papers" },
  { id: "book", label: "Books" },
  { id: "preprint", label: "Preprints" },
  { id: "review", label: "Reviews" },
  { id: "thesis", label: "Theses" },
  { id: "dataset", label: "Datasets" },
  { id: "other", label: "Others" },
];

/** The kinds that have a tab of their own; "Others" is everything else. */
const NAMED_TYPES = ["article", "book", "book-chapter", "preprint", "review", "dissertation", "dataset"];

export function parseCategory(value: string | null | undefined): DiscoverCategory {
  return DISCOVER_CATEGORIES.some((category) => category.id === value) ? (value as DiscoverCategory) : "all";
}

/**
 * The OpenAlex filters of a tab (joined with commas, which means AND).
 * Books, theses, datasets and the rest often have no abstract, so only
 * "All", journal and conference papers, preprints and reviews keep the
 * has-an-abstract filter that keeps those results readable.
 */
export function categoryFilters(category: DiscoverCategory): string[] {
  switch (category) {
    case "journal":
      return ["has_abstract:true", "type:article", "primary_location.source.type:journal"];
    case "conference":
      return ["has_abstract:true", "primary_location.source.type:conference"];
    case "book":
      return ["type:book|book-chapter"];
    case "preprint":
      return ["has_abstract:true", "type:preprint"];
    case "review":
      return ["has_abstract:true", "type:review"];
    case "thesis":
      return ["type:dissertation"];
    case "dataset":
      return ["type:dataset"];
    case "other":
      return NAMED_TYPES.map((type) => `type:!${type}`);
    default:
      return ["has_abstract:true"];
  }
}

/** The label on one result ("Conference paper", "Book chapter", ...). */
export function paperKindLabel(type: string | null, venueType: string | null): string {
  if (venueType === "conference") return "Conference paper";
  switch (type) {
    case "article":
      return venueType === "journal" ? "Journal article" : "Article";
    case "book":
      return "Book";
    case "book-chapter":
      return "Book chapter";
    case "preprint":
      return "Preprint";
    case "review":
      return "Review";
    case "dissertation":
      return "Thesis";
    case "dataset":
      return "Dataset";
    case null:
    case "":
      return "Other";
    default: {
      const words = type.replace(/[-_]+/g, " ").trim();
      return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Other";
    }
  }
}

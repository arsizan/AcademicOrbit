// Discover's result tabs (All, Journal articles, Conference papers, Books, ...), like the tabs under a
// Google search. Each tab is an OpenAlex filter, so it searches all works of that kind. Used by the
// server (filters) and the page (tabs and the label on each result).

/** A tab id. */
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

/** The tabs, in order. */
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

/** Kinds with a tab of their own; "Others" is everything else. */
const NAMED_TYPES = ["article", "book", "book-chapter", "preprint", "review", "dissertation", "dataset"];

/** A tab id from the address (?type=), or "all". */
export function parseCategory(value: string | null | undefined): DiscoverCategory {
  return DISCOVER_CATEGORIES.some((category) => category.id === value) ? (value as DiscoverCategory) : "all";
}

/** The OpenAlex filters of a tab (joined with commas = AND). */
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

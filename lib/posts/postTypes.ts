// What a post can be: one list for the post editor, the badge on a post and the public pages, in four
// groups (papers and writing; data, code and methods; talks and teaching; community).

/** Colour group of a type (paper, output, talk, community). */
export type PostTypeTone = "paper" | "output" | "talk" | "community";

/** One post type: value, label, group, colour, category and a hint for the editor. */
export type PostTypeInfo = {
  value: string;
  label: string;
  group: string;
  tone: PostTypeTone;
  category: string;
  hint: string;
};

/** The four groups of the type menu. */
export const POST_TYPE_GROUPS = [
  "Papers and writing",
  "Data, code and methods",
  "Talks and teaching",
  "Community",
] as const;

/** Group: papers and writing. */
const PAPERS = POST_TYPE_GROUPS[0];
/** Group: data, code and methods. */
const OUTPUTS = POST_TYPE_GROUPS[1];
/** Group: talks and teaching. */
const TALKS = POST_TYPE_GROUPS[2];
/** Group: community. */
const COMMUNITY = POST_TYPE_GROUPS[3];

/** Every post type (value saved in contents.post_type). */
export const POST_TYPES: PostTypeInfo[] = [
  { value: "preprint", label: "Preprint", group: PAPERS, tone: "paper", category: "research_paper", hint: "A complete manuscript shared before peer review." },
  { value: "published_paper", label: "Published Paper", group: PAPERS, tone: "paper", category: "research_paper", hint: "A peer-reviewed journal article that is already out." },
  { value: "conference_paper", label: "Conference Paper", group: PAPERS, tone: "paper", category: "research_paper", hint: "A paper accepted at, or presented in, a conference." },
  { value: "paper_draft", label: "Paper Draft", group: PAPERS, tone: "paper", category: "research_paper", hint: "Work in progress you want feedback or co-authors for." },
  { value: "thesis", label: "Thesis / Dissertation", group: PAPERS, tone: "paper", category: "research_paper", hint: "An undergraduate, master's or doctoral thesis." },
  { value: "book_chapter", label: "Book / Chapter", group: PAPERS, tone: "paper", category: "research_paper", hint: "A book, or a chapter you wrote in one." },
  { value: "technical_report", label: "Technical Report", group: PAPERS, tone: "paper", category: "research_paper", hint: "A project, lab or institutional report." },
  { value: "research_proposal", label: "Research Proposal", group: PAPERS, tone: "paper", category: "research_paper", hint: "A plan for a study, to find feedback, funding or a team." },

  { value: "dataset", label: "Dataset", group: OUTPUTS, tone: "output", category: "dataset", hint: "Data others can reuse, with a note on how it was collected." },
  { value: "code_project", label: "Code / Project", group: OUTPUTS, tone: "output", category: "code_project", hint: "Software, a notebook or a repository behind your research." },
  { value: "method", label: "Method / Protocol", group: OUTPUTS, tone: "output", category: "article", hint: "A procedure someone else could follow step by step." },
  { value: "negative_results", label: "Negative Results", group: OUTPUTS, tone: "output", category: "article", hint: "What did not work. It saves other people the same months." },
  { value: "patent", label: "Patent", group: OUTPUTS, tone: "output", category: "article", hint: "A filed or granted patent." },

  { value: "presentation", label: "Presentation", group: TALKS, tone: "talk", category: "presentation", hint: "Slides from a talk, seminar or defence." },
  { value: "poster", label: "Poster", group: TALKS, tone: "talk", category: "presentation", hint: "A conference or department poster." },
  { value: "teaching_material", label: "Teaching Material", group: TALKS, tone: "talk", category: "article", hint: "Lecture notes, a syllabus, a lab sheet or a tutorial." },

  { value: "research_note", label: "Research Note", group: COMMUNITY, tone: "community", category: "general_post", hint: "A short update, finding or thought from your work." },
  { value: "question", label: "Question", group: COMMUNITY, tone: "community", category: "question", hint: "Ask the community. Say what you already tried." },
  { value: "opportunity", label: "Opportunity", group: COMMUNITY, tone: "community", category: "announcement", hint: "A position, scholarship, grant or call for papers." },
  { value: "event", label: "Event", group: COMMUNITY, tone: "community", category: "announcement", hint: "A seminar, workshop, conference or deadline." },
  { value: "announcement", label: "Announcement", group: COMMUNITY, tone: "community", category: "announcement", hint: "News for your department, lab or batch." },
];

/** A post without a known type counts as a Research Note. */
export const DEFAULT_POST_TYPE = "research_note";

/** Post types by value. */
const BY_VALUE = new Map(POST_TYPES.map((type) => [type.value, type]));

/** The type's details; unknown or missing values count as a Research Note. */
export function postTypeInfo(value: string | null | undefined): PostTypeInfo {
  return BY_VALUE.get(value || DEFAULT_POST_TYPE) ?? BY_VALUE.get(DEFAULT_POST_TYPE)!;
}

/** "Conference Paper"; a value this list does not know is shown as written. */
export function postTypeLabel(value: string | null | undefined): string {
  if (!value) return postTypeInfo(null).label;
  const known = BY_VALUE.get(value);
  if (known) return known.label;
  return value
    .replaceAll("_", " ")
    .slice(0, 40)
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** True when the type is written up like a paper (abstract, DOI, full text). */
export function isPaperType(value: string | null | undefined): boolean {
  return postTypeInfo(value).category === "research_paper";
}

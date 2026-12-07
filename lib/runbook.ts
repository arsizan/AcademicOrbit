/**
 * 7 Dec 2026: the Research Runbook of a workspace: its research brief (the
 * question, the hypothesis and what it is aiming for), the papers it starts
 * from and its experiment log (what was tried, what worked, what failed and
 * why). Database: supabase/migrations/20261207000000_research_runbook.sql.
 *
 * Shared by the workspace's Runbook tab, the handover summary, Discover's
 * "Add to workspace" and the Feed, which opens a post draft made from an
 * experiment ("Share as post"). Nothing is posted by itself: the draft opens
 * in the post editor, where the member changes it and publishes it, or not.
 */

// ─── The brief ─────────────────────────────────────────────────────────────

export type TargetTrack = "thesis" | "course_project" | "conference" | "journal" | "other";

export const TARGET_TRACKS: { value: TargetTrack; label: string }[] = [
  { value: "thesis", label: "Thesis" },
  { value: "course_project", label: "Course project" },
  { value: "conference", label: "Conference paper" },
  { value: "journal", label: "Journal article" },
  { value: "other", label: "Other" },
];

export function targetTrackLabel(value: string | null | undefined): string | null {
  return TARGET_TRACKS.find((track) => track.value === value)?.label ?? null;
}

export type ResearchBrief = {
  research_question: string | null;
  hypothesis: string | null;
  target_track: string | null;
};

// ─── Seed papers and experiments ───────────────────────────────────────────

export type SeedPaper = {
  id: string;
  workspace_id: string;
  added_by: string | null;
  openalex_id: string | null;
  doi: string | null;
  title: string;
  authors: string | null;
  year: number | null;
  venue: string | null;
  url: string | null;
  note: string | null;
  created_at: string | null;
};

export type ExperimentOutcome = "worked" | "failed" | "partial";

export const OUTCOMES: { value: ExperimentOutcome; label: string }[] = [
  { value: "worked", label: "Worked" },
  { value: "failed", label: "Failed" },
  { value: "partial", label: "Partly worked" },
];

export function outcomeLabel(value: string | null | undefined): string {
  return OUTCOMES.find((outcome) => outcome.value === value)?.label ?? "Not set";
}

/** The heading of an entry's "reason" text, by how it went. */
export function reasonLabel(value: string | null | undefined): string {
  if (value === "worked") return "Notes";
  if (value === "partial") return "What held it back, and what changed next";
  return "Why it failed, and what changed next";
}

export type Experiment = {
  id: string;
  workspace_id: string;
  author_id: string | null;
  title: string;
  method: string | null;
  dataset: string | null;
  setup: string | null;
  result: string | null;
  outcome: ExperimentOutcome;
  reason: string | null;
  link: string | null;
  shared_post_id: string | null;
  created_at: string | null;
  updated_at: string | null;
};

/** The same limits as the database (characters). */
export const RUNBOOK_LIMITS = {
  question: 1000,
  hypothesis: 2000,
  paperTitle: 500,
  note: 1000,
  experimentTitle: 200,
  method: 2000,
  dataset: 500,
  setup: 2000,
  result: 2000,
  reason: 2000,
  link: 1000,
} as const;

/** A web link the database accepts (http or https), or null. */
export function webLink(value: string | null | undefined): string | null {
  const text = (value || "").trim();
  if (!text || text.length > RUNBOOK_LIMITS.link) return null;
  return /^https?:\/\/[^\s]+$/i.test(text) ? text : null;
}

/** The DOI in "10.1000/xyz", "doi:10.1000/xyz" or "https://doi.org/10.1000/xyz", or null. */
export function doiFrom(value: string | null | undefined): string | null {
  const text = (value || "").trim().replace(/^doi:\s*/i, "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  return /^10\.\d{4,9}\/\S+$/.test(text) && text.length <= 200 ? text : null;
}

/**
 * What was typed as a paper's link: a DOI (kept as the DOI, with its
 * doi.org link) or a web link. "invalid" when it is neither.
 */
export function paperLinkFrom(value: string): { doi: string | null; url: string | null } | "invalid" {
  const text = value.trim();
  if (!text) return { doi: null, url: null };
  const doi = doiFrom(text);
  if (doi) return { doi, url: `https://doi.org/${doi}` };
  const url = webLink(text);
  return url ? { doi: null, url } : "invalid";
}

/** Where a seed paper opens: its link, else its DOI. */
export function seedPaperHref(paper: Pick<SeedPaper, "url" | "doi">): string | null {
  return webLink(paper.url) || (paper.doi ? `https://doi.org/${paper.doi}` : null);
}

/**
 * The Runbook's tables are not in the database yet (the migration was not
 * run): a clear message instead of an empty Runbook.
 */
export function isRunbookMissing(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  const text = typeof message === "string" ? message.toLowerCase() : "";
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "PGRST202" ||
    code === "42883" ||
    text.includes("could not find the table") ||
    text.includes("could not find the function")
  );
}

export const RUNBOOK_MISSING_MESSAGE =
  "The Runbook is not set up on the server yet (its database update has not been run).";

// ─── "Share as post": a draft for the Feed's post editor ──────────────────

const DRAFT_KEY = "academicorbit.runbook.postDraft";

export type ExperimentPostDraft = {
  userId: string;
  experimentId: string;
  experimentTitle: string;
  postType: "negative_results" | "research_note";
  title: string;
  content: string;
  keywords: string;
};

/**
 * The post an experiment would make. A failed or partly working one is a
 * "Negative Results" post (what did not work saves others the same months);
 * one that worked is a "Research Note". Only what the author wrote in this
 * entry is used: no workspace name, no teammates.
 */
export function experimentPostDraft(
  experiment: Experiment,
  userId: string,
  topics: string | null,
): ExperimentPostDraft {
  const lines: string[] = [];
  const add = (label: string, value: string | null) => {
    const text = (value || "").trim();
    if (text) lines.push(`${label}: ${text}`);
  };

  add("Method", experiment.method);
  add("Data", experiment.dataset);
  add("Setup", experiment.setup);
  add("Result", experiment.result);
  add(
    experiment.outcome === "worked"
      ? "Notes"
      : experiment.outcome === "partial"
        ? "What held it back, and what we changed"
        : "Why it did not work, and what we changed",
    experiment.reason,
  );
  add("Code or data", webLink(experiment.link));
  // The post needs some text: at least what was tried (the title says it too).
  if (lines.length === 0) add("What we tried", experiment.title);

  const lead =
    experiment.outcome === "failed"
      ? "What did not work"
      : experiment.outcome === "partial"
        ? "What partly worked"
        : "What worked";

  return {
    userId,
    experimentId: experiment.id,
    experimentTitle: experiment.title,
    postType: experiment.outcome === "worked" ? "research_note" : "negative_results",
    title: `${lead}: ${experiment.title}`.slice(0, 200),
    content: lines.join("\n"),
    keywords: (topics || "").trim().slice(0, 200),
  };
}

/** Kept for the Feed in this tab only; false when the browser does not allow it. */
export function saveExperimentPostDraft(draft: ExperimentPostDraft): boolean {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** The draft saved by this member, or null. */
export function readExperimentPostDraft(userId: string): ExperimentPostDraft | null {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) || "null") as Partial<ExperimentPostDraft> | null;
    if (
      !value ||
      value.userId !== userId ||
      typeof value.experimentId !== "string" ||
      typeof value.title !== "string" ||
      typeof value.content !== "string" ||
      (value.postType !== "negative_results" && value.postType !== "research_note")
    ) {
      return null;
    }
    return {
      userId,
      experimentId: value.experimentId,
      experimentTitle: typeof value.experimentTitle === "string" ? value.experimentTitle : "",
      postType: value.postType,
      title: value.title,
      content: value.content,
      keywords: typeof value.keywords === "string" ? value.keywords : "",
    };
  } catch {
    return null;
  }
}

export function clearExperimentPostDraft() {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage is off: there is nothing to clear.
  }
}

/** The Feed address that opens the post editor with the draft. */
export const SHARE_EXPERIMENT_HREF = "/feed?compose=experiment";

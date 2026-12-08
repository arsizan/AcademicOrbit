"use client";

// Workspace > Runbook tab (Research Runbook): the research brief (question, hypothesis, target), the
// seed papers (reading list) and the experiment log (what worked, what failed and why). Tables:
// workspace_seed_papers and workspace_experiments; the brief is saved with update_workspace_brief.
// Shared helpers and limits: lib/runbook.ts. Rendered by app/workspace/UI.tsx.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  ExternalLink,
  FileText,
  FlaskConical,
  NotebookPen,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Share2,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/log";
import { confirmAction, friendlyError, notify } from "@/lib/feedback";
import {
  OUTCOMES,
  RUNBOOK_LIMITS,
  RUNBOOK_MISSING_MESSAGE,
  SHARE_EXPERIMENT_HREF,
  TARGET_TRACKS,
  experimentPostDraft,
  isRunbookMissing,
  outcomeLabel,
  paperLinkFrom,
  reasonLabel,
  saveExperimentPostDraft,
  seedPaperHref,
  targetTrackLabel,
  webLink,
  type Experiment,
  type ExperimentOutcome,
  type ResearchBrief,
  type SeedPaper,
} from "@/lib/runbook";
import type { Workspace, WorkspaceMember } from "./UI";

/** Props from WorkspaceUI: the workspace, the member, whether they own it, the team, onBriefSaved. */
type RunbookPanelProps = {
  workspace: Workspace;
  userId: string;
  isOwner: boolean;
  members: WorkspaceMember[];
  onBriefSaved: (brief: ResearchBrief) => void;
};

/** Fields of the experiment form. */
type ExperimentForm = {
  title: string;
  method: string;
  dataset: string;
  setup: string;
  result: string;
  outcome: ExperimentOutcome | "";
  reason: string;
  link: string;
};

/** An empty experiment form. */
const EMPTY_FORM: ExperimentForm = {
  title: "",
  method: "",
  dataset: "",
  setup: "",
  result: "",
  outcome: "",
  reason: "",
  link: "",
};

/** Shared style of the Runbook's cards. */
const CARD = "bg-card rounded-2xl border border-border shadow-sm";
/** Shared style of the Runbook's fields. */
const INPUT =
  "w-full px-3 py-2.5 text-sm bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none transition-all";
/** Shared style of the Runbook's labels. */
const LABEL = "text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1";
/** Shared style of the main buttons. */
const PRIMARY_BUTTON =
  "flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
/** Shared style of the small buttons. */
const QUIET_BUTTON =
  "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

/** Colour of an outcome: worked green, failed red, partly worked amber. */
function outcomeStyle(outcome: string) {
  if (outcome === "worked") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (outcome === "failed") return "bg-red-50 text-red-700 border-red-200";
  return "bg-amber-50 text-amber-800 border-amber-200";
}

/** Date as "Dec 7, 2026". */
function formatDay(dateString: string | null | undefined) {
  if (!dateString) return "";
  try {
    return new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(
      new Date(dateString),
    );
  } catch {
    return "";
  }
}

/** Small loading circle. */
function Spinner({ light = false }: { light?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block w-3 h-3 rounded-full border-2 animate-spin ${
        light ? "border-white/30 border-t-white" : "border-primary/20 border-t-primary"
      }`}
    />
  );
}

/** Worked / Failed / Partly worked label of an experiment. */
export function OutcomeBadge({ outcome }: { outcome: string }) {
  return (
    <span className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full border ${outcomeStyle(outcome)}`}>
      {outcomeLabel(outcome)}
    </span>
  );
}

/**
 * The Runbook tab. workspace / userId / isOwner / members come from WorkspaceUI;
 * onBriefSaved = WorkspaceClient.handleBriefSaved (shows the new brief everywhere at once).
 */
export default function RunbookPanel({ workspace, userId, isOwner, members, onBriefSaved }: RunbookPanelProps) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [loadProblem, setLoadProblem] = useState("");
  const [reloadCount, setReloadCount] = useState(0);
  const [papers, setPapers] = useState<SeedPaper[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);

  // On open (or another workspace / Try again): loads the seed papers and the experiments.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [paperResult, experimentResult] = await Promise.all([
          supabase
            .from("workspace_seed_papers")
            .select("*")
            .eq("workspace_id", workspace.id)
            .order("created_at", { ascending: false }),
          supabase
            .from("workspace_experiments")
            .select("*")
            .eq("workspace_id", workspace.id)
            .order("created_at", { ascending: false }),
        ]);
        if (cancelled) return;

        const error = paperResult.error || experimentResult.error;
        if (error) throw error;

        setPapers((paperResult.data || []) as SeedPaper[]);
        setExperiments((experimentResult.data || []) as Experiment[]);
        setLoadProblem("");
      } catch (error) {
        if (cancelled) return;
        logDev("RUNBOOK LOAD ERROR:", error);
        setLoadProblem(isRunbookMissing(error) ? RUNBOOK_MISSING_MESSAGE : friendlyError(error, "The Runbook could not be loaded."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [workspace.id, reloadCount]);

  /** Runs on "Try again" after a loading problem. */
  const retry = () => {
    setLoading(true);
    setLoadProblem("");
    setReloadCount((count) => count + 1);
  };

  /** "You", the member's name, "Workspace owner" or "Former member" for a person id. */
  const personName = (personId: string | null) => {
    if (personId && personId === userId) return "You";
    const member = personId ? members.find((item) => item.user_id === personId) : null;
    if (member) return member.profile?.full_name || member.profile?.email?.split("@")[0] || "Workspace member";
    if (personId && personId === workspace.owner_id) return "Workspace owner";
    return "Former member";
  };

  const [editingBrief, setEditingBrief] = useState(false);
  const [questionDraft, setQuestionDraft] = useState("");
  const [hypothesisDraft, setHypothesisDraft] = useState("");
  const [trackDraft, setTrackDraft] = useState("");
  const [savingBrief, setSavingBrief] = useState(false);
  const questionRef = useRef<HTMLTextAreaElement>(null);

  const hasBrief = Boolean(workspace.research_question || workspace.hypothesis || workspace.target_track);

  /** Runs on "Edit brief" / "Write the brief": opens the brief form with the saved values. */
  const startBrief = () => {
    setQuestionDraft(workspace.research_question || "");
    setHypothesisDraft(workspace.hypothesis || "");
    setTrackDraft(workspace.target_track || "");
    setEditingBrief(true);
    window.setTimeout(() => questionRef.current?.focus(), 0);
  };

  /**
   * Runs on "Save brief": saves question, hypothesis and target with the database function
   * update_workspace_brief, then onBriefSaved.
   */
  const saveBrief = async () => {
    if (savingBrief) return;
    setSavingBrief(true);
    try {
      const brief: ResearchBrief = {
        research_question: questionDraft.trim() || null,
        hypothesis: hypothesisDraft.trim() || null,
        target_track: trackDraft || null,
      };
      const { error } = await supabase.rpc("update_workspace_brief", {
        p_workspace_id: workspace.id,
        p_research_question: brief.research_question,
        p_hypothesis: brief.hypothesis,
        p_target_track: brief.target_track,
      });
      if (error) {
        logDev("RUNBOOK BRIEF ERROR:", error);
        notify(isRunbookMissing(error) ? RUNBOOK_MISSING_MESSAGE : friendlyError(error, "Could not save the research brief."), "error");
        return;
      }
      onBriefSaved(brief);
      setEditingBrief(false);
      notify("Research brief saved.", "success");
    } finally {
      setSavingBrief(false);
    }
  };

  const [paperFormOpen, setPaperFormOpen] = useState(false);
  const [paperTitle, setPaperTitle] = useState("");
  const [paperLink, setPaperLink] = useState("");
  const [paperNote, setPaperNote] = useState("");
  const [savingPaper, setSavingPaper] = useState(false);
  const [noteEdit, setNoteEdit] = useState<{ id: string; text: string } | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [removingPaperId, setRemovingPaperId] = useState("");

  /** The owner or the person who added a paper can change / remove it. */
  const canChangePaper = (paper: SeedPaper) => isOwner || (paper.added_by !== null && paper.added_by === userId);

  /**
   * Runs on "Add paper": checks the DOI / link (lib/runbook paperLinkFrom) and inserts the paper into
   * workspace_seed_papers. (Discover adds papers with app/discover/AddToWorkspace.tsx.)
   */
  const addPaper = async () => {
    const title = paperTitle.trim();
    if (!title) {
      notify("Add the paper's title first.", "info");
      return;
    }
    const link = paperLinkFrom(paperLink);
    if (link === "invalid") {
      notify("Paste a DOI (10.…) or a link that starts with http:// or https://.", "info");
      return;
    }

    setSavingPaper(true);
    try {
      const { data, error } = await supabase
        .from("workspace_seed_papers")
        .insert({
          workspace_id: workspace.id,
          added_by: userId,
          title: title.slice(0, RUNBOOK_LIMITS.paperTitle),
          doi: link.doi,
          url: link.url,
          note: paperNote.trim() || null,
        })
        .select("*")
        .single();
      if (error || !data) {
        logDev("RUNBOOK ADD PAPER ERROR:", error);
        notify(isRunbookMissing(error) ? RUNBOOK_MISSING_MESSAGE : friendlyError(error, "Could not add the paper."), "error");
        return;
      }
      setPapers((current) => [data as SeedPaper, ...current]);
      setPaperTitle("");
      setPaperLink("");
      setPaperNote("");
      setPaperFormOpen(false);
      notify("Paper added to the seed papers.", "success");
    } finally {
      setSavingPaper(false);
    }
  };

  /** Runs on "Save note": saves a paper's note (why it matters). */
  const saveNote = async () => {
    if (!noteEdit || savingNote) return;
    setSavingNote(true);
    try {
      const { data, error } = await supabase
        .from("workspace_seed_papers")
        .update({ note: noteEdit.text.trim() || null })
        .eq("id", noteEdit.id)
        .select("*")
        .single();
      if (error || !data) {
        logDev("RUNBOOK NOTE ERROR:", error);
        notify(friendlyError(error, "Could not save the note."), "error");
        return;
      }
      setPapers((current) => current.map((paper) => (paper.id === noteEdit.id ? (data as SeedPaper) : paper)));
      setNoteEdit(null);
    } finally {
      setSavingNote(false);
    }
  };

  /** Runs on "Remove" (after a confirm box): deletes the paper from workspace_seed_papers. */
  const removePaper = async (paper: SeedPaper) => {
    const confirmed = await confirmAction({
      title: "Remove this paper?",
      message: `"${paper.title}" will no longer be one of this workspace's seed papers.`,
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!confirmed) return;

    setRemovingPaperId(paper.id);
    try {
      const { data, error } = await supabase.from("workspace_seed_papers").delete().eq("id", paper.id).select("id");
      if (error || !data || data.length === 0) {
        logDev("RUNBOOK REMOVE PAPER ERROR:", error);
        notify(friendlyError(error, "Could not remove the paper."), "error");
        return;
      }
      setPapers((current) => current.filter((item) => item.id !== paper.id));
      if (noteEdit?.id === paper.id) setNoteEdit(null);
    } finally {
      setRemovingPaperId("");
    }
  };

  const [filter, setFilter] = useState<"all" | ExperimentOutcome>("all");
  const [form, setForm] = useState<ExperimentForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingExperiment, setSavingExperiment] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const formRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  /** How many experiments worked, failed and partly worked (filter buttons). */
  const counts = useMemo(() => {
    const result = { worked: 0, failed: 0, partial: 0 };
    experiments.forEach((experiment) => {
      if (experiment.outcome in result) result[experiment.outcome] += 1;
    });
    return result;
  }, [experiments]);

  const shownExperiments = filter === "all" ? experiments : experiments.filter((item) => item.outcome === filter);

  /** Changes one field of the experiment form. */
  const setField = (key: keyof ExperimentForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  /** Scrolls to the experiment form (next to the log on a wide screen, under it on a phone). */
  const goToForm = () => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => titleRef.current?.focus({ preventScroll: true }), 0);
  };

  /** Runs on "Edit" on my own experiment: fills the form with it. */
  const startEdit = (experiment: Experiment) => {
    setEditingId(experiment.id);
    setForm({
      title: experiment.title || "",
      method: experiment.method || "",
      dataset: experiment.dataset || "",
      setup: experiment.setup || "",
      result: experiment.result || "",
      outcome: experiment.outcome,
      reason: experiment.reason || "",
      link: experiment.link || "",
    });
    goToForm();
  };

  /** Runs on "Cancel": empties the form. */
  const cancelEdit = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  /**
   * Runs on "Log experiment" / "Save changes": checks title, outcome and link, then updates the
   * experiment (editing) or inserts a new one into workspace_experiments.
   */
  const saveExperiment = async () => {
    if (savingExperiment) return;
    const title = form.title.trim();
    if (!title) {
      notify("Say what you tried first.", "info");
      return;
    }
    if (!form.outcome) {
      notify("Choose how it went: Worked, Failed or Partly worked.", "info");
      return;
    }
    const linkText = form.link.trim();
    const link = linkText ? webLink(linkText) : null;
    if (linkText && !link) {
      notify("The link must start with http:// or https://.", "info");
      return;
    }

    const fields = {
      title: title.slice(0, RUNBOOK_LIMITS.experimentTitle),
      method: form.method.trim() || null,
      dataset: form.dataset.trim() || null,
      setup: form.setup.trim() || null,
      result: form.result.trim() || null,
      outcome: form.outcome,
      reason: form.reason.trim() || null,
      link,
    };

    setSavingExperiment(true);
    try {
      if (editingId) {
        const id = editingId;
        const { data, error } = await supabase
          .from("workspace_experiments")
          .update(fields)
          .eq("id", id)
          .select("*")
          .single();
        if (error || !data) {
          logDev("RUNBOOK EDIT EXPERIMENT ERROR:", error);
          notify(friendlyError(error, "Could not save the changes."), "error");
          return;
        }
        setExperiments((current) => current.map((item) => (item.id === id ? (data as Experiment) : item)));
        notify("Experiment updated.", "success");
      } else {
        const { data, error } = await supabase
          .from("workspace_experiments")
          .insert({ ...fields, workspace_id: workspace.id, author_id: userId })
          .select("*")
          .single();
        if (error || !data) {
          logDev("RUNBOOK LOG EXPERIMENT ERROR:", error);
          notify(isRunbookMissing(error) ? RUNBOOK_MISSING_MESSAGE : friendlyError(error, "Could not log the experiment."), "error");
          return;
        }
        setExperiments((current) => [data as Experiment, ...current]);
        setFilter("all");
        notify("Experiment logged.", "success");
      }
      setEditingId(null);
      setForm(EMPTY_FORM);
    } finally {
      setSavingExperiment(false);
    }
  };

  /** Runs on "Delete" (author or owner, after a confirm box): deletes the experiment for the whole team. */
  const deleteExperiment = async (experiment: Experiment) => {
    const confirmed = await confirmAction({
      title: "Delete this experiment?",
      message: `"${experiment.title}" is removed from the log for the whole team. This cannot be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!confirmed) return;

    setDeletingId(experiment.id);
    try {
      const { data, error } = await supabase.from("workspace_experiments").delete().eq("id", experiment.id).select("id");
      if (error || !data || data.length === 0) {
        logDev("RUNBOOK DELETE EXPERIMENT ERROR:", error);
        notify(friendlyError(error, "Could not delete the experiment."), "error");
        return;
      }
      setExperiments((current) => current.filter((item) => item.id !== experiment.id));
      if (editingId === experiment.id) cancelEdit();
    } finally {
      setDeletingId("");
    }
  };

  /**
   * Runs on "Share as post": keeps a post draft made from the experiment (lib/runbook) and opens the
   * Feed's post editor (/feed?compose=experiment). The member decides there.
   */
  const shareExperiment = (experiment: Experiment) => {
    const draft = experimentPostDraft(experiment, userId, workspace.research_area);
    if (!saveExperimentPostDraft(draft)) {
      notify("Your browser did not allow the draft to be kept. Allow this site to store data, then try again.", "error");
      return;
    }
    router.push(SHARE_EXPERIMENT_HREF);
  };

  const discoverHref = workspace.research_area
    ? `/discover?q=${encodeURIComponent(workspace.research_area)}`
    : "/discover";

  if (loading) {
    return (
      <div className={`${CARD} p-10 text-center`} role="status">
        <Spinner />
        <p className="text-sm text-muted-foreground mt-3">Loading the Runbook…</p>
      </div>
    );
  }

  if (loadProblem) {
    return (
      <div className={`${CARD} p-8 text-center`} role="alert">
        <AlertCircle className="w-8 h-8 mx-auto text-amber-700" aria-hidden="true" />
        <p className="text-sm font-bold text-foreground mt-3">{loadProblem}</p>
        <button type="button" onClick={retry} className={`${QUIET_BUTTON} mt-4`}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Runbook header and the Handover summary link (/workspace/handover) */}
      <div className={`${CARD} p-5 flex flex-wrap items-start justify-between gap-4`}>
        <div className="min-w-0 max-w-2xl">
          <h3 className="text-base font-extrabold text-foreground flex items-center gap-2">
            <NotebookPen className="w-5 h-5 text-primary" aria-hidden="true" /> Research Runbook
          </h3>
          <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
            The question you are answering, the papers you start from, and every experiment: what worked,
            what failed and why. Your team sees it here, and anyone who joins later can pick up where you are.
          </p>
        </div>
        <Link href={`/workspace/handover?workspaceId=${workspace.id}`} className={QUIET_BUTTON}>
          <Printer className="w-3.5 h-3.5" aria-hidden="true" /> Handover summary
        </Link>
      </div>

      {/* Research brief: question, hypothesis, target */}
      <section aria-labelledby="runbook-brief-heading" className={`${CARD} p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="runbook-brief-heading" className="text-sm font-bold text-foreground flex items-center gap-2">
            <Target className="w-4 h-4 text-primary" aria-hidden="true" /> Research brief
          </h3>
          {!editingBrief && hasBrief && (
            <button type="button" onClick={startBrief} className={QUIET_BUTTON}>
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit brief
            </button>
          )}
        </div>

        {editingBrief ? (
          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="runbook-question" className={LABEL}>Research question</label>
              <textarea
                id="runbook-question"
                ref={questionRef}
                value={questionDraft}
                onChange={(event) => setQuestionDraft(event.target.value)}
                maxLength={RUNBOOK_LIMITS.question}
                rows={2}
                placeholder="What does this project want to find out?"
                className={`${INPUT} resize-y leading-relaxed`}
              />
            </div>
            <div>
              <label htmlFor="runbook-hypothesis" className={LABEL}>Hypothesis</label>
              <textarea
                id="runbook-hypothesis"
                value={hypothesisDraft}
                onChange={(event) => setHypothesisDraft(event.target.value)}
                maxLength={RUNBOOK_LIMITS.hypothesis}
                rows={3}
                placeholder="What do you expect to find, and why?"
                className={`${INPUT} resize-y leading-relaxed`}
              />
            </div>
            <div className="max-w-xs">
              <label htmlFor="runbook-target" className={LABEL}>Target</label>
              <select
                id="runbook-target"
                value={trackDraft}
                onChange={(event) => setTrackDraft(event.target.value)}
                className={INPUT}
              >
                <option value="">Not decided yet</option>
                {TARGET_TRACKS.map((track) => (
                  <option key={track.value} value={track.value}>{track.label}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" onClick={saveBrief} disabled={savingBrief} className={PRIMARY_BUTTON}>
                {savingBrief && <Spinner light />}
                {savingBrief ? "Saving…" : "Save brief"}
              </button>
              <button type="button" onClick={() => setEditingBrief(false)} disabled={savingBrief} className={QUIET_BUTTON}>
                Cancel
              </button>
            </div>
          </div>
        ) : hasBrief ? (
          <dl className="mt-4 grid gap-4 md:grid-cols-[1fr_1fr_auto]">
            <div className="min-w-0">
              <dt className={LABEL}>Research question</dt>
              <dd className="text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words">
                {workspace.research_question || <span className="text-muted-foreground">Not written yet</span>}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className={LABEL}>Hypothesis</dt>
              <dd className="text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words">
                {workspace.hypothesis || <span className="text-muted-foreground">Not written yet</span>}
              </dd>
            </div>
            <div>
              <dt className={LABEL}>Target</dt>
              <dd className="text-sm font-semibold text-foreground">
                {targetTrackLabel(workspace.target_track) || <span className="font-normal text-muted-foreground">Not decided yet</span>}
              </dd>
            </div>
          </dl>
        ) : (
          <div className="mt-3 rounded-xl border border-dashed border-border bg-muted/40 p-5 text-center">
            <p className="text-sm text-foreground">
              Write down the question this project answers, what you expect to find, and what it is for.
            </p>
            <button type="button" onClick={startBrief} className={`${PRIMARY_BUTTON} mx-auto mt-3`}>
              <Pencil className="w-4 h-4" aria-hidden="true" /> Write the brief
            </button>
          </div>
        )}
      </section>

      {/* Seed papers: the reading list (from Discover's "Add to workspace" or added by hand) */}
      <section aria-labelledby="runbook-papers-heading" className={`${CARD} p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="runbook-papers-heading" className="text-sm font-bold text-foreground flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" aria-hidden="true" /> Seed papers
            <span className="text-xs font-semibold text-muted-foreground">({papers.length})</span>
          </h3>
          <div className="flex flex-wrap gap-2">
            <Link href={discoverHref} className={QUIET_BUTTON}>
              <Search className="w-3.5 h-3.5" aria-hidden="true" /> Find papers in Discover
            </Link>
            <button
              type="button"
              onClick={() => setPaperFormOpen((open) => !open)}
              aria-expanded={paperFormOpen}
              aria-controls="runbook-paper-form"
              className={QUIET_BUTTON}
            >
              {paperFormOpen ? <X className="w-3.5 h-3.5" aria-hidden="true" /> : <Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              {paperFormOpen ? "Close" : "Add a paper by hand"}
            </button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
          The papers this work builds on. On Discover, a result&apos;s &ldquo;Add to workspace&rdquo; puts it here.
        </p>

        {paperFormOpen && (
          // Add a paper by hand: title, DOI or link, why it matters
          <div id="runbook-paper-form" className="mt-4 grid gap-3 rounded-xl border border-border bg-muted/30 p-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label htmlFor="runbook-paper-title" className={LABEL}>Title</label>
              <input
                id="runbook-paper-title"
                value={paperTitle}
                onChange={(event) => setPaperTitle(event.target.value)}
                maxLength={RUNBOOK_LIMITS.paperTitle}
                placeholder="The paper's title"
                className={INPUT}
              />
            </div>
            <div>
              <label htmlFor="runbook-paper-link" className={LABEL}>DOI or link (optional)</label>
              <input
                id="runbook-paper-link"
                value={paperLink}
                onChange={(event) => setPaperLink(event.target.value)}
                maxLength={RUNBOOK_LIMITS.link}
                placeholder="10.1000/xyz or https://…"
                className={INPUT}
              />
            </div>
            <div>
              <label htmlFor="runbook-paper-note" className={LABEL}>Why it matters (optional)</label>
              <input
                id="runbook-paper-note"
                value={paperNote}
                onChange={(event) => setPaperNote(event.target.value)}
                maxLength={RUNBOOK_LIMITS.note}
                placeholder="e.g. the baseline we compare with"
                className={INPUT}
              />
            </div>
            <div className="md:col-span-2">
              <button type="button" onClick={addPaper} disabled={savingPaper || !paperTitle.trim()} className={PRIMARY_BUTTON}>
                {savingPaper ? <Spinner light /> : <Plus className="w-4 h-4" aria-hidden="true" />}
                {savingPaper ? "Adding…" : "Add paper"}
              </button>
            </div>
          </div>
        )}

        {papers.length === 0 ? (
          <p className="text-xs text-muted-foreground italic mt-4">
            No seed papers yet. Search on Discover and choose &ldquo;Add to workspace&rdquo;, or add one by hand.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {papers.map((paper) => {
              const href = seedPaperHref(paper);
              const details = [paper.authors, paper.year ? String(paper.year) : null, paper.venue].filter(Boolean).join(" · ");
              const editingThis = noteEdit?.id === paper.id;
              return (
                // One seed paper: title (link), details, who added it, note, Edit note / Remove
                <li key={paper.id} className="py-3 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0" aria-hidden="true">
                    <FileText className="w-4 h-4 text-red-500" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-semibold text-foreground leading-snug break-words">
                      {href ? (
                        <a href={href} target="_blank" rel="noreferrer" className="hover:text-primary hover:underline">
                          {paper.title}
                          <ExternalLink className="inline w-3 h-3 ml-1 -mt-0.5 text-muted-foreground" aria-hidden="true" />
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      ) : (
                        paper.title
                      )}
                    </h4>
                    {details && <p className="text-xs text-muted-foreground mt-0.5 break-words">{details}</p>}

                    {editingThis ? (
                      <div className="mt-2 space-y-2">
                        <label htmlFor={`runbook-note-${paper.id}`} className="sr-only">Note on {paper.title}</label>
                        <textarea
                          id={`runbook-note-${paper.id}`}
                          value={noteEdit.text}
                          onChange={(event) => setNoteEdit({ id: paper.id, text: event.target.value })}
                          maxLength={RUNBOOK_LIMITS.note}
                          rows={2}
                          placeholder="Why this paper matters for the work"
                          className={`${INPUT} resize-y`}
                        />
                        <div className="flex gap-2">
                          <button type="button" onClick={saveNote} disabled={savingNote} className={QUIET_BUTTON}>
                            {savingNote && <Spinner />} Save note
                          </button>
                          <button type="button" onClick={() => setNoteEdit(null)} disabled={savingNote} className={QUIET_BUTTON}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      paper.note && (
                        <p className="text-xs text-foreground mt-1.5 leading-relaxed whitespace-pre-wrap break-words border-l-2 border-primary/40 pl-2">
                          {paper.note}
                        </p>
                      )
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-[11px] text-muted-foreground">
                        Added by {personName(paper.added_by)}
                        {paper.created_at ? ` · ${formatDay(paper.created_at)}` : ""}
                      </span>
                      {canChangePaper(paper) && !editingThis && (
                        <>
                          <button
                            type="button"
                            onClick={() => setNoteEdit({ id: paper.id, text: paper.note || "" })}
                            className="text-[11px] font-semibold text-primary hover:underline"
                          >
                            {paper.note ? "Edit note" : "Add note"}
                          </button>
                          <button
                            type="button"
                            onClick={() => removePaper(paper)}
                            disabled={removingPaperId === paper.id}
                            className="text-[11px] font-semibold text-red-700 hover:underline disabled:opacity-50"
                          >
                            {removingPaperId === paper.id ? "Removing…" : "Remove"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-4">
        {/* Experiment log: filter by outcome, then each experiment */}
        <section aria-labelledby="runbook-log-heading" className="space-y-3 min-w-0">
          <div className={`${CARD} p-5`}>
            <h3 id="runbook-log-heading" className="text-sm font-bold text-foreground flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-primary" aria-hidden="true" /> Experiment log
              <span className="text-xs font-semibold text-muted-foreground">({experiments.length})</span>
            </h3>
            <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
              Log what you tried, including what did not work. A failed run written down here saves the next
              person the same weeks.
            </p>
            <button type="button" onClick={goToForm} className={`${QUIET_BUTTON} mt-3 xl:hidden`}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Log an experiment
            </button>
            <div role="group" aria-label="Show experiments" className="mt-3 flex flex-wrap gap-2">
              {([
                { value: "all", label: "All", count: experiments.length },
                { value: "worked", label: "Worked", count: counts.worked },
                { value: "failed", label: "Failed", count: counts.failed },
                { value: "partial", label: "Partly worked", count: counts.partial },
              ] as const).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filter === option.value}
                  onClick={() => setFilter(option.value)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    filter === option.value
                      ? "bg-primary text-white border-primary"
                      : "bg-card text-foreground border-border hover:bg-muted"
                  }`}
                >
                  {option.label} ({option.count})
                </button>
              ))}
            </div>
          </div>

          {shownExperiments.length === 0 ? (
            <div className="bg-muted/40 rounded-2xl border border-dashed border-border p-10 text-center">
              <FlaskConical className="w-10 h-10 mx-auto mb-3 text-muted-foreground/30" aria-hidden="true" />
              <p className="text-sm font-bold text-foreground">
                {experiments.length === 0 ? "No experiments logged yet" : "None with this outcome"}
              </p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed max-w-sm mx-auto">
                {experiments.length === 0
                  ? "Use “Log an experiment” to write down a run: the method, the data, the result and why it worked or not."
                  : "Choose “All” to see every experiment."}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {shownExperiments.map((experiment) => {
                const mine = experiment.author_id !== null && experiment.author_id === userId;
                const canDelete = mine || isOwner;
                const link = webLink(experiment.link);
                const edited =
                  experiment.updated_at &&
                  experiment.created_at &&
                  new Date(experiment.updated_at).getTime() - new Date(experiment.created_at).getTime() > 60_000;
                const facts = [
                  { label: "Method", value: experiment.method },
                  { label: "Data", value: experiment.dataset },
                  { label: "Setup", value: experiment.setup },
                  { label: "Result", value: experiment.result },
                ].filter((fact) => fact.value);
                return (
                  <li key={experiment.id}>
                    {/* One experiment: outcome, title, author, method / data / setup / result, why, link, Share / Edit / Delete */}
                    <article className={`${CARD} p-5`} aria-labelledby={`experiment-${experiment.id}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <OutcomeBadge outcome={experiment.outcome} />
                        <h4 id={`experiment-${experiment.id}`} className="text-sm font-bold text-foreground break-words min-w-0">
                          {experiment.title}
                        </h4>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        {personName(experiment.author_id)}
                        {experiment.created_at ? ` · ${formatDay(experiment.created_at)}` : ""}
                        {edited ? " · edited" : ""}
                      </p>

                      {facts.length > 0 && (
                        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                          {facts.map((fact) => (
                            <div key={fact.label} className="min-w-0">
                              <dt className={LABEL}>{fact.label}</dt>
                              <dd className="text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words">{fact.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}

                      {experiment.reason && (
                        <div className="mt-3 rounded-xl bg-muted/60 border-l-2 border-primary px-3 py-2">
                          <p className={LABEL}>{reasonLabel(experiment.outcome)}</p>
                          <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words">{experiment.reason}</p>
                        </div>
                      )}

                      {link && (
                        <a
                          href={link}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline break-all"
                        >
                          <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" /> Code or data
                          <span className="sr-only"> for {experiment.title} (opens in a new tab)</span>
                        </a>
                      )}

                      {(mine || canDelete || experiment.shared_post_id) && (
                        <div className="mt-4 pt-3 border-t border-border flex flex-wrap items-center gap-2">
                          {experiment.shared_post_id ? (
                            <Link
                              href={`/feed?post=${experiment.shared_post_id}`}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
                            >
                              <Share2 className="w-3.5 h-3.5" aria-hidden="true" /> Shared as a post: view it
                            </Link>
                          ) : (
                            mine && (
                              <button type="button" onClick={() => shareExperiment(experiment)} className={QUIET_BUTTON}>
                                <Share2 className="w-3.5 h-3.5" aria-hidden="true" /> Share as post
                                <span className="sr-only">: {experiment.title}</span>
                              </button>
                            )
                          )}
                          {mine && (
                            <button type="button" onClick={() => startEdit(experiment)} className={QUIET_BUTTON}>
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit
                              <span className="sr-only"> {experiment.title}</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => deleteExperiment(experiment)}
                              disabled={deletingId === experiment.id}
                              className={`${QUIET_BUTTON} text-red-700`}
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              {deletingId === experiment.id ? "Deleting…" : "Delete"}
                              <span className="sr-only"> {experiment.title}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div ref={formRef} className="scroll-mt-24">
          {/* Experiment form: what was tried, outcome, method, data, setup, result, why, link */}
          <section
            aria-labelledby="runbook-form-heading"
            className={`${CARD} p-5 space-y-3 xl:sticky xl:top-[76px]`}
          >
            <h3 id="runbook-form-heading" className="text-sm font-bold text-foreground flex items-center gap-2">
              {editingId ? <Pencil className="w-4 h-4 text-primary" aria-hidden="true" /> : <Plus className="w-4 h-4 text-primary" aria-hidden="true" />}
              {editingId ? "Edit experiment" : "Log an experiment"}
            </h3>

            <div>
              <label htmlFor="runbook-exp-title" className={LABEL}>What did you try?</label>
              <input
                id="runbook-exp-title"
                ref={titleRef}
                value={form.title}
                onChange={(event) => setField("title", event.target.value)}
                maxLength={RUNBOOK_LIMITS.experimentTitle}
                placeholder="e.g. BiLSTM with GloVe embeddings"
                className={INPUT}
              />
            </div>

            <div>
              <p id="runbook-exp-outcome" className={LABEL}>How did it go?</p>
              <div role="group" aria-labelledby="runbook-exp-outcome" className="grid grid-cols-3 gap-1.5">
                {OUTCOMES.map((outcome) => (
                  <button
                    key={outcome.value}
                    type="button"
                    aria-pressed={form.outcome === outcome.value}
                    onClick={() => setField("outcome", outcome.value)}
                    className={`px-2 py-2 rounded-lg text-xs font-bold border transition-colors ${
                      form.outcome === outcome.value
                        ? outcomeStyle(outcome.value)
                        : "bg-card text-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {outcome.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="runbook-exp-method" className={LABEL}>Method or approach</label>
              <textarea
                id="runbook-exp-method"
                value={form.method}
                onChange={(event) => setField("method", event.target.value)}
                maxLength={RUNBOOK_LIMITS.method}
                rows={2}
                placeholder="The model, technique or procedure"
                className={`${INPUT} resize-y`}
              />
            </div>

            <div>
              <label htmlFor="runbook-exp-dataset" className={LABEL}>Data</label>
              <input
                id="runbook-exp-dataset"
                value={form.dataset}
                onChange={(event) => setField("dataset", event.target.value)}
                maxLength={RUNBOOK_LIMITS.dataset}
                placeholder="Dataset, sample or source"
                className={INPUT}
              />
            </div>

            <div>
              <label htmlFor="runbook-exp-setup" className={LABEL}>Setup</label>
              <textarea
                id="runbook-exp-setup"
                value={form.setup}
                onChange={(event) => setField("setup", event.target.value)}
                maxLength={RUNBOOK_LIMITS.setup}
                rows={2}
                placeholder="Settings, parameters, hardware"
                className={`${INPUT} resize-y`}
              />
            </div>

            <div>
              <label htmlFor="runbook-exp-result" className={LABEL}>Result</label>
              <textarea
                id="runbook-exp-result"
                value={form.result}
                onChange={(event) => setField("result", event.target.value)}
                maxLength={RUNBOOK_LIMITS.result}
                rows={2}
                placeholder="e.g. F1 0.61 on the test set"
                className={`${INPUT} resize-y`}
              />
            </div>

            <div>
              <label htmlFor="runbook-exp-reason" className={LABEL}>Why, and what you changed next</label>
              <textarea
                id="runbook-exp-reason"
                value={form.reason}
                onChange={(event) => setField("reason", event.target.value)}
                maxLength={RUNBOOK_LIMITS.reason}
                rows={3}
                placeholder="Why it worked or failed, and what you tried after it"
                className={`${INPUT} resize-y`}
              />
            </div>

            <div>
              <label htmlFor="runbook-exp-link" className={LABEL}>Code, notebook or data link (optional)</label>
              <input
                id="runbook-exp-link"
                type="url"
                inputMode="url"
                value={form.link}
                onChange={(event) => setField("link", event.target.value)}
                maxLength={RUNBOOK_LIMITS.link}
                placeholder="https://…"
                className={INPUT}
              />
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Only this workspace&apos;s members see the log. Nothing is posted unless you choose
              &ldquo;Share as post&rdquo; and publish it yourself.
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={saveExperiment}
                disabled={savingExperiment || !form.title.trim() || !form.outcome}
                className={`${PRIMARY_BUTTON} flex-1`}
              >
                {savingExperiment ? <Spinner light /> : <FlaskConical className="w-4 h-4" aria-hidden="true" />}
                {savingExperiment ? "Saving…" : editingId ? "Save changes" : "Log experiment"}
              </button>
              {editingId && (
                <button type="button" onClick={cancelEdit} disabled={savingExperiment} className={QUIET_BUTTON}>
                  Cancel
                </button>
              )}
            </div>
          </section>
        </div>
      </div>

      <p className="text-center">
        <Link
          href={`/workspace/handover?workspaceId=${workspace.id}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          Make a handover summary of this workspace <ArrowRight className="w-3 h-3" aria-hidden="true" />
        </Link>
      </p>
    </div>
  );
}

"use client";

// Research Runbook: handover summary of a workspace (/workspace/handover?workspaceId=...). One page
// to read, print or save as PDF: brief, team, progress, experiments, seed papers, next steps, recent
// updates and files. Opened from the Runbook's "Handover summary" link.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import AppNav from "@/components/AppNav";
import AppSkeleton from "@/components/AppSkeleton";
import LoadError from "@/components/LoadError";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/log";
import {
  outcomeLabel,
  reasonLabel,
  seedPaperHref,
  targetTrackLabel,
  webLink,
  type Experiment,
  type SeedPaper,
} from "@/lib/runbook";

/** Workspace fields used in the summary. */
type HandoverWorkspace = {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  research_area: string | null;
  workspace_type: string | null;
  due_date: string | null;
  created_at: string | null;
  research_question?: string | null;
  hypothesis?: string | null;
  target_track?: string | null;
};

/** A team member. */
type HandoverMember = { user_id: string; role: string; created_at: string | null };
/** A task. */
type HandoverTask = {
  id: string;
  title: string;
  status: string;
  priority: string | null;
  due_date: string | null;
  assigned_to: string | null;
};
/** A milestone. */
type HandoverMilestone = { id: string; title: string; description: string | null; status: string; due_date: string | null };
/** A team update. */
type HandoverUpdate = { id: string; author_id: string | null; body: string; created_at: string | null };
/** A file (name, size, category). */
type HandoverFile = {
  id: string;
  original_name: string;
  file_size: number | null;
  file_category: string | null;
  uploaded_by: string | null;
  created_at: string | null;
};

/** Everything the summary shows, plus people's names. */
type Handover = {
  workspace: HandoverWorkspace;
  members: HandoverMember[];
  tasks: HandoverTask[];
  milestones: HandoverMilestone[];
  updates: HandoverUpdate[];
  files: HandoverFile[];
  papers: SeedPaper[];
  experiments: Experiment[];
  names: Record<string, string>;
};

/** Readable names of task / milestone statuses. */
const STATUS_LABELS: Record<string, string> = {
  todo: "To do",
  in_progress: "In progress",
  review: "Review",
  completed: "Completed",
  planned: "Planned",
};

/** When printing, only the summary is printed (no menus or buttons). */
const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  #handover-summary, #handover-summary * { visibility: visible !important; }
  @page { margin: 14mm; }
}
`;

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

/** File size as KB / MB. */
function formatSize(bytes: number | null) {
  if (!bytes || bytes <= 0) return "";
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(1)} MB`;
}

/** A titled part of the summary. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7 print:mt-6">
      <h2 className="text-base font-extrabold text-foreground border-b border-border pb-1.5 print:break-after-avoid">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Grey note when a part is empty. */
function Nothing({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground italic">{children}</p>;
}

/** One labelled fact in the header (area, type, deadline, date). */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words">{children}</dd>
    </div>
  );
}

/**
 * Reads ?workspaceId= (must be a valid id), loads the workspace and draws the summary.
 * Rendered by app/workspace/handover/page.tsx.
 */
export default function HandoverClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("workspaceId") || "";
  const workspaceId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestedId) ? requestedId : "";

  const [status, setStatus] = useState<"loading" | "ready" | "not-found" | "error">("loading");
  const [handover, setHandover] = useState<Handover | null>(null);
  const [madeOn, setMadeOn] = useState("");

  // On open: checks sign-in, loads the workspace (not found if it does not exist or I am not a member),
  // its members, tasks, milestones, last 10 updates, files, seed papers and experiments, then people's names.
  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;

    const load = async () => {
      try {
        const user = await getCurrentUserSafe();
        if (!user) {
          router.push("/auth/login");
          return;
        }

        const { data: workspace, error: workspaceError } = await supabase
          .from("workspaces")
          .select("*")
          .eq("id", workspaceId)
          .maybeSingle();
        if (cancelled) return;
        if (workspaceError) throw workspaceError;
        if (!workspace) {
          setStatus("not-found");
          return;
        }

        const [members, tasks, milestones, updates, files, papers, experiments] = await Promise.all([
          supabase
            .from("workspace_members")
            .select("user_id, role, created_at")
            .eq("workspace_id", workspaceId)
            .order("created_at", { ascending: true }),
          supabase
            .from("workspace_tasks")
            .select("id, title, status, priority, due_date, assigned_to")
            .eq("workspace_id", workspaceId)
            .order("created_at", { ascending: true }),
          supabase
            .from("workspace_milestones")
            .select("id, title, description, status, due_date")
            .eq("workspace_id", workspaceId)
            .order("created_at", { ascending: true }),
          supabase
            .from("workspace_updates")
            .select("id, author_id, body, created_at")
            .eq("workspace_id", workspaceId)
            .order("created_at", { ascending: false })
            .limit(10),
          supabase
            .from("workspace_files")
            .select("id, original_name, file_size, file_category, uploaded_by, created_at")
            .eq("workspace_id", workspaceId)
            .order("created_at", { ascending: false }),
          supabase
            .from("workspace_seed_papers")
            .select("*")
            .eq("workspace_id", workspaceId)
            .order("created_at", { ascending: true }),
          supabase
            .from("workspace_experiments")
            .select("*")
            .eq("workspace_id", workspaceId)
            .order("created_at", { ascending: true }),
        ]);
        if (cancelled) return;

        const failed = [members, tasks, milestones, updates, files, papers, experiments].find((result) => result.error);
        if (failed?.error) throw failed.error;

        const result: Handover = {
          workspace: workspace as HandoverWorkspace,
          members: (members.data || []) as HandoverMember[],
          tasks: (tasks.data || []) as HandoverTask[],
          milestones: (milestones.data || []) as HandoverMilestone[],
          updates: (updates.data || []) as HandoverUpdate[],
          files: (files.data || []) as HandoverFile[],
          papers: (papers.data || []) as SeedPaper[],
          experiments: (experiments.data || []) as Experiment[],
          names: {},
        };

        const ids = new Set<string>([result.workspace.owner_id]);
        result.members.forEach((item) => ids.add(item.user_id));
        result.tasks.forEach((item) => item.assigned_to && ids.add(item.assigned_to));
        result.updates.forEach((item) => item.author_id && ids.add(item.author_id));
        result.files.forEach((item) => item.uploaded_by && ids.add(item.uploaded_by));
        result.papers.forEach((item) => item.added_by && ids.add(item.added_by));
        result.experiments.forEach((item) => item.author_id && ids.add(item.author_id));
        const { data: profiles, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", [...ids].filter(Boolean));
        if (cancelled) return;
        if (profileError) logDev("HANDOVER NAMES ERROR:", profileError);
        ((profiles || []) as { id: string; full_name: string | null }[]).forEach((profile) => {
          if (profile.full_name) result.names[profile.id] = profile.full_name;
        });

        setHandover(result);
        setMadeOn(formatDay(new Date().toISOString()));
        setStatus("ready");
      } catch (error) {
        if (cancelled) return;
        if (isAuthLockError(error)) {
          logDev("HANDOVER AUTH LOCK ERROR:", error);
          return;
        }
        logDev("HANDOVER LOAD ERROR:", error);
        setStatus("error");
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, router]);

  /** Tasks done and progress %, open tasks by due date, open milestones and experiment outcome counts. */
  const summary = useMemo(() => {
    if (!handover) return null;
    const done = handover.tasks.filter((task) => task.status === "completed").length;
    const openTasks = handover.tasks
      .filter((task) => task.status !== "completed")
      .sort((a, b) => (a.due_date || "9999").localeCompare(b.due_date || "9999"));
    const openMilestones = handover.milestones.filter((milestone) => milestone.status !== "completed");
    const outcomes = { worked: 0, failed: 0, partial: 0 };
    handover.experiments.forEach((experiment) => {
      if (experiment.outcome in outcomes) outcomes[experiment.outcome] += 1;
    });
    return {
      done,
      progress: handover.tasks.length ? Math.round((done / handover.tasks.length) * 100) : 0,
      openTasks,
      openMilestones,
      outcomes,
    };
  }, [handover]);

  if (!workspaceId || status === "not-found") {
    return (
      <main className="min-h-screen bg-background">
        <AppNav activePage="workspace" />
        <div className="flex justify-center px-4 py-20">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
            <h1 className="text-lg font-bold text-foreground">Handover summary not found</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              This workspace does not exist, or you are not one of its members.
            </p>
            <Link href="/workspace" className="mt-5 inline-flex text-sm font-semibold text-primary hover:underline">
              Go to your workspaces
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (status === "error") return <LoadError activePage="workspace" />;

  if (status === "loading" || !handover || !summary) {
    return <AppSkeleton activePage="workspace" variant="generic" />;
  }

  const { workspace } = handover;
  /** A person's name (or "Workspace owner" / "Member" / "Former member"). */
  const nameOf = (personId: string | null) => {
    if (!personId) return "Former member";
    return handover.names[personId] || (personId === workspace.owner_id ? "Workspace owner" : "Member");
  };
  const target = targetTrackLabel(workspace.target_track);

  return (
    <main className="min-h-screen bg-background pb-24 lg:pb-12 print:bg-white print:pb-0">
      <style>{PRINT_CSS}</style>
      <div className="print:hidden">
        <AppNav activePage="workspace" />
      </div>

      <div className="max-w-3xl mx-auto px-4 py-6 print:max-w-none print:p-0">
        <div className="print:hidden mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/workspace?workspaceId=${workspace.id}&tab=runbook`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to the workspace
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary/90 transition-colors"
          >
            <Printer className="w-4 h-4" aria-hidden="true" /> Print or save as PDF
          </button>
        </div>

        {/* The summary (only this part is printed) */}
        <article
          id="handover-summary"
          className="bg-card rounded-2xl border border-border shadow-sm p-6 sm:p-8 print:rounded-none print:border-0 print:shadow-none print:p-0"
        >
          <header className="border-b border-border pb-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">Handover summary</p>
            <h1 className="mt-1 text-2xl font-extrabold text-foreground break-words">{workspace.title}</h1>
            {workspace.description && (
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap break-words">
                {workspace.description}
              </p>
            )}
            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Fact label="Research area">{workspace.research_area || "General"}</Fact>
              <Fact label="Workspace">{workspace.workspace_type === "shared" ? "Shared" : "Personal"}</Fact>
              <Fact label="Deadline">{formatDay(workspace.due_date) || "None"}</Fact>
              <Fact label="Made on">{madeOn}</Fact>
            </dl>
          </header>

          <Section title="Research brief">
            {workspace.research_question || workspace.hypothesis || target ? (
              <dl className="space-y-3">
                <Fact label="Research question">{workspace.research_question || "Not written yet"}</Fact>
                <Fact label="Hypothesis">{workspace.hypothesis || "Not written yet"}</Fact>
                <Fact label="Target">{target || "Not decided yet"}</Fact>
              </dl>
            ) : (
              <Nothing>No research brief yet.</Nothing>
            )}
          </Section>

          <Section title="Team">
            {handover.members.length === 0 ? (
              <Nothing>{nameOf(workspace.owner_id)} (owner)</Nothing>
            ) : (
              <ul className="space-y-1 text-sm text-foreground">
                {handover.members.map((member) => (
                  <li key={member.user_id}>
                    <span className="font-semibold">{nameOf(member.user_id)}</span>
                    <span className="text-muted-foreground">
                      {" "}· {member.role === "owner" ? "Owner" : "Member"}
                      {member.created_at ? ` since ${formatDay(member.created_at)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Where things stand">
            <p className="text-sm text-foreground">
              {handover.tasks.length === 0
                ? "No tasks yet."
                : `${summary.done} of ${handover.tasks.length} tasks done (${summary.progress}%).`}
            </p>
            {handover.milestones.length > 0 && (
              <ul className="mt-3 space-y-1.5 text-sm">
                {handover.milestones.map((milestone) => (
                  <li key={milestone.id} className="break-words">
                    <span className="font-semibold text-foreground">{milestone.title}</span>
                    <span className="text-muted-foreground">
                      {" "}· {STATUS_LABELS[milestone.status] || milestone.status}
                      {milestone.due_date ? ` · due ${formatDay(milestone.due_date)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Experiments">
            {handover.experiments.length === 0 ? (
              <Nothing>No experiments logged yet.</Nothing>
            ) : (
              <>
                <p className="text-sm text-foreground">
                  {handover.experiments.length} logged: {summary.outcomes.worked} worked, {summary.outcomes.failed} failed,{" "}
                  {summary.outcomes.partial} partly worked. Oldest first.
                </p>
                <ol className="mt-3 space-y-4">
                  {handover.experiments.map((experiment, index) => {
                    const link = webLink(experiment.link);
                    return (
                      <li key={experiment.id} className="rounded-xl border border-border p-4 print:break-inside-avoid">
                        <h3 className="text-sm font-bold text-foreground break-words">
                          {index + 1}. {experiment.title}{" "}
                          <span className="font-semibold text-muted-foreground">({outcomeLabel(experiment.outcome)})</span>
                        </h3>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {nameOf(experiment.author_id)}
                          {experiment.created_at ? ` · ${formatDay(experiment.created_at)}` : ""}
                        </p>
                        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                          {experiment.method && <Fact label="Method">{experiment.method}</Fact>}
                          {experiment.dataset && <Fact label="Data">{experiment.dataset}</Fact>}
                          {experiment.setup && <Fact label="Setup">{experiment.setup}</Fact>}
                          {experiment.result && <Fact label="Result">{experiment.result}</Fact>}
                        </dl>
                        {experiment.reason && (
                          <dl className="mt-2">
                            <Fact label={reasonLabel(experiment.outcome)}>{experiment.reason}</Fact>
                          </dl>
                        )}
                        {link && (
                          <p className="mt-2 text-xs text-muted-foreground break-all">
                            Code or data: <a href={link} target="_blank" rel="noreferrer" className="text-primary hover:underline">{link}</a>
                          </p>
                        )}
                        {experiment.shared_post_id && (
                          <p className="mt-1 text-xs text-muted-foreground">Shared as a post on AcademicOrbit.</p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </Section>

          <Section title="Seed papers">
            {handover.papers.length === 0 ? (
              <Nothing>No seed papers yet.</Nothing>
            ) : (
              <ol className="space-y-3 list-decimal pl-5">
                {handover.papers.map((paper) => {
                  const href = seedPaperHref(paper);
                  const details = [paper.authors, paper.year ? String(paper.year) : null, paper.venue].filter(Boolean).join(" · ");
                  return (
                    <li key={paper.id} className="text-sm text-foreground print:break-inside-avoid">
                      <span className="font-semibold break-words">{paper.title}</span>
                      {details && <span className="block text-xs text-muted-foreground break-words">{details}</span>}
                      {href && (
                        <a href={href} target="_blank" rel="noreferrer" className="block text-xs text-primary hover:underline break-all">
                          {paper.doi ? `doi:${paper.doi}` : href}
                        </a>
                      )}
                      {paper.note && <span className="block text-xs mt-0.5 whitespace-pre-wrap break-words">Why: {paper.note}</span>}
                      <span className="block text-[11px] text-muted-foreground">Added by {nameOf(paper.added_by)}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Section>

          <Section title="Next steps">
            {summary.openTasks.length === 0 && summary.openMilestones.length === 0 ? (
              <Nothing>No open tasks or milestones.</Nothing>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {summary.openMilestones.map((milestone) => (
                  <li key={`m-${milestone.id}`} className="break-words">
                    <span className="font-semibold text-foreground">Milestone: {milestone.title}</span>
                    <span className="text-muted-foreground">
                      {" "}· {STATUS_LABELS[milestone.status] || milestone.status}
                      {milestone.due_date ? ` · due ${formatDay(milestone.due_date)}` : ""}
                    </span>
                  </li>
                ))}
                {summary.openTasks.map((task) => (
                  <li key={`t-${task.id}`} className="break-words">
                    <span className="font-semibold text-foreground">{task.title}</span>
                    <span className="text-muted-foreground">
                      {" "}· {STATUS_LABELS[task.status] || task.status}
                      {task.priority ? ` · ${task.priority} priority` : ""}
                      {task.assigned_to ? ` · ${nameOf(task.assigned_to)}` : ""}
                      {task.due_date ? ` · due ${formatDay(task.due_date)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Recent updates">
            {handover.updates.length === 0 ? (
              <Nothing>No updates yet.</Nothing>
            ) : (
              <ul className="space-y-3">
                {handover.updates.map((update) => (
                  <li key={update.id} className="text-sm print:break-inside-avoid">
                    <p className="text-[11px] text-muted-foreground">
                      {nameOf(update.author_id)}
                      {update.created_at ? ` · ${formatDay(update.created_at)}` : ""}
                    </p>
                    <p className="text-foreground leading-relaxed whitespace-pre-wrap break-words">{update.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Files">
            {handover.files.length === 0 ? (
              <Nothing>No files yet.</Nothing>
            ) : (
              <ul className="space-y-1 text-sm">
                {handover.files.map((file) => (
                  <li key={file.id} className="break-words">
                    <span className="font-semibold text-foreground">{file.original_name}</span>
                    <span className="text-muted-foreground">
                      {formatSize(file.file_size) ? ` · ${formatSize(file.file_size)}` : ""}
                      {` · ${nameOf(file.uploaded_by)}`}
                      {file.created_at ? ` · ${formatDay(file.created_at)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* Footer: made on, and where the files are */}
          <footer className="mt-8 pt-4 border-t border-border text-[11px] text-muted-foreground">
            Made with AcademicOrbit on {madeOn}. The files are in the workspace; only its members can open them.
          </footer>
        </article>
      </div>
    </main>
  );
}

"use client";

// Discover: "Add to workspace" button on every paper. Saves the paper as a seed paper of one of the
// member's workspaces (the Research Runbook's reading list, table workspace_seed_papers).

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, FolderPlus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getCurrentUserSafe } from "@/lib/authSafe";
import { friendlyError, notify } from "@/lib/feedback";
import { logDev } from "@/lib/log";
import { RUNBOOK_LIMITS, RUNBOOK_MISSING_MESSAGE, doiFrom, isRunbookMissing, webLink } from "@/lib/runbook";
import type { Paper } from "@/lib/scholar/types";

/** A workspace the member can add the paper to. */
type WorkspaceChoice = { id: string; title: string };

/** Up to ten author names, then "et al.". */
function authorList(paper: Paper) {
  const names = paper.authors.map((author) => author.name).filter(Boolean);
  const text = names.slice(0, 10).join(", ") + (names.length > 10 ? ", et al." : "");
  return text.slice(0, 1000) || null;
}

/** paper = the result shown in PaperCard (app/discover/UI.tsx). */
export default function AddToWorkspace({ paper }: { paper: Paper }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [choices, setChoices] = useState<WorkspaceChoice[]>([]);
  const [savingId, setSavingId] = useState("");
  const [addedTo, setAddedTo] = useState<string[]>([]);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  /** Closes the workspace list. */
  const close = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  /** Opens the list and loads the member's workspaces (first time only). */
  const toggle = async () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setLoading(true);
    const { data, error } = await supabase
      .from("workspaces")
      .select("id, title")
      .order("created_at", { ascending: false });
    setLoading(false);
    if (error) {
      logDev("DISCOVER WORKSPACES ERROR:", error);
      notify(friendlyError(error, "Could not load your workspaces."), "error");
      setOpen(false);
      return;
    }
    setChoices((data || []) as WorkspaceChoice[]);
  };

  /**
   * Runs when a workspace is chosen: inserts the paper (OpenAlex id, DOI, title, authors, year,
   * venue, link) into workspace_seed_papers. The same paper can be added once per workspace.
   */
  const add = async (workspace: WorkspaceChoice) => {
    if (savingId) return;
    setSavingId(workspace.id);
    try {
      const user = await getCurrentUserSafe();
      if (!user) {
        notify("Your session expired. Sign in again to keep papers.", "error");
        return;
      }

      const doi = doiFrom(paper.doi);
      const { error } = await supabase.from("workspace_seed_papers").insert({
        workspace_id: workspace.id,
        added_by: user.id,
        openalex_id: paper.id ? paper.id.slice(0, 40) : null,
        doi,
        title: (paper.title || "").trim().slice(0, RUNBOOK_LIMITS.paperTitle) || "Untitled work",
        authors: authorList(paper),
        year: paper.year && paper.year >= 1000 && paper.year <= 2100 ? paper.year : null,
        venue: paper.journal?.name ? paper.journal.name.slice(0, 300) : null,
        url: webLink(paper.landingPageUrl) || (doi ? `https://doi.org/${doi}` : null) || webLink(paper.pdfUrl),
      });

      if (error) {
        if (error.code === "23505") {
          setAddedTo((current) => (current.includes(workspace.id) ? current : [...current, workspace.id]));
          notify(`This paper is already in "${workspace.title}".`, "info");
          close();
          return;
        }
        logDev("ADD TO WORKSPACE ERROR:", error);
        notify(isRunbookMissing(error) ? RUNBOOK_MISSING_MESSAGE : friendlyError(error, "Could not add the paper."), "error");
        return;
      }

      setAddedTo((current) => (current.includes(workspace.id) ? current : [...current, workspace.id]));
      notify(`Added to "${workspace.title}". It is with the seed papers in the workspace's Runbook.`, "success");
      close();
    } finally {
      setSavingId("");
    }
  };

  const added = addedTo.length > 0;

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
      >
        {added ? (
          <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
        ) : (
          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {added ? "Added to workspace" : "Add to workspace"}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={panelId}
          className="basis-full rounded-xl border border-border bg-muted/40 p-3"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close();
            }
          }}
        >
          <p className="text-xs font-semibold text-foreground">Keep it with the seed papers of:</p>
          {loading ? (
            <p className="mt-2 text-xs text-muted-foreground" role="status">Loading your workspaces…</p>
          ) : choices.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              You have no workspace yet.{" "}
              <Link href="/workspace" className="font-semibold text-primary hover:underline">
                Create a workspace
              </Link>{" "}
              first.
            </p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {choices.map((workspace) => {
                const done = addedTo.includes(workspace.id);
                return (
                  <li key={workspace.id} className="min-w-0 max-w-full">
                    <button
                      type="button"
                      onClick={() => add(workspace)}
                      disabled={Boolean(savingId)}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-60"
                    >
                      {done && <Check className="h-3.5 w-3.5 flex-shrink-0 text-emerald-700" aria-hidden="true" />}
                      <span className="truncate">{workspace.title}</span>
                      {savingId === workspace.id && <span className="sr-only">(adding)</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

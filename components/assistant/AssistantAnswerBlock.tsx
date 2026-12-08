"use client";

// One answer of the AI assistant, as blocks: the answer text (with [1], [2] buttons that jump to the cited
// paper), helpful links, the papers, AcademicOrbit members working on it, and follow-up questions.
// Nothing the AI writes is used as HTML.

import { Fragment, useCallback, useRef } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ExternalLink,
  FileText,
  GraduationCap,
  Quote,
  Sparkles,
  Unlock,
  Users,
} from "lucide-react";
import type { AssistantAnswer } from "@/lib/ai/types";

/** A paragraph, a numbered list or a bullet list. */
type TextBlock =
  | { type: "p"; lines: string[] }
  | { type: "ol"; start: number; items: string[] }
  | { type: "ul"; items: string[] };

/** Splits a help / small-talk answer into paragraphs and lists. */
function toBlocks(text: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  let last: TextBlock | undefined;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^#{1,6}\s+/, "");
    if (!line) {
      last = undefined;
      continue;
    }

    const numbered = line.match(/^(\d{1,2})[.)]\s+(.+)$/);
    const bullet = line.match(/^[-•*]\s+(.+)$/);

    if (numbered) {
      if (last?.type === "ol") last.items.push(numbered[2]);
      else blocks.push((last = { type: "ol", start: Number(numbered[1]), items: [numbered[2]] }));
    } else if (bullet) {
      if (last?.type === "ul") last.items.push(bullet[1]);
      else blocks.push((last = { type: "ul", items: [bullet[1]] }));
    } else if (last?.type === "p") {
      last.lines.push(line);
    } else {
      blocks.push((last = { type: "p", lines: [line] }));
    }
  }

  return blocks;
}

/** **bold** parts as <strong>, the rest as plain text. */
function inline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*)/g).map((piece, index) =>
    /^\*\*[^*\n]+\*\*$/.test(piece) ? (
      <strong key={index} className="font-semibold">
        {piece.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={index}>{piece}</Fragment>
    ),
  );
}

/** Draws a non-research answer (help, small talk, general knowledge) with lists and bold. */
function RichText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2.5">
      {toBlocks(text).map((block, index) =>
        block.type === "p" ? (
          <p key={index}>
            {block.lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                {inline(line)}
              </Fragment>
            ))}
          </p>
        ) : block.type === "ol" ? (
          <ol
            key={index}
            start={block.start}
            className="flex list-decimal flex-col gap-1.5 pl-5 marker:font-semibold marker:text-primary"
          >
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex} className="pl-0.5">
                {inline(item)}
              </li>
            ))}
          </ol>
        ) : (
          <ul key={index} className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex} className="pl-0.5">
                {inline(item)}
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

/** Only links inside AcademicOrbit ("/workspace"), never another site. */
const IN_APP_PATH = /^\/(?!\/)[\w\-/?=&.]*$/;

/**
 * answer comes from ResearchAssistant (streamed from /api/assistant); onFollowUp asks a follow-up
 * question; onNavigate closes the panel on phones.
 */
export default function AssistantAnswerBlock({
  answer,
  onFollowUp,
  onNavigate,
}: {
  answer: AssistantAnswer;
  onFollowUp: (query: string) => void;
  onNavigate?: () => void;
}) {
  const links = (answer.links ?? []).filter((link) => IN_APP_PATH.test(link.href));

  const paperRefs = useRef<Record<string, HTMLLIElement | null>>({});

  /** [n] clicked: scrolls to that paper and flashes it. */
  const jumpToPaper = useCallback((paperId: string) => {
    const node = paperRefs.current[paperId];
    if (!node) return;

    node.scrollIntoView({ behavior: "smooth", block: "center" });
    node.animate(
      [
        { backgroundColor: "rgba(79,70,229,0.14)" },
        { backgroundColor: "transparent" },
      ],
      { duration: 1200, easing: "ease-out" },
    );
  }, []);

  /** Turns every [n] in a research answer into a button for paper n. */
  const renderAnswerText = (text: string) => {
    const pieces = text.split(/(\[\d+\])/g);

    return pieces.map((piece, index) => {
      const marker = piece.match(/^\[(\d+)\]$/);
      if (!marker) return <span key={index}>{piece}</span>;

      const position = Number(marker[1]);
      const paper = answer.papers[position - 1];
      if (!paper) return null;

      return (
        <button
          key={index}
          type="button"
          onClick={() => jumpToPaper(paper.id)}
          title={paper.title}
          className="mx-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded bg-primary/12 px-1 align-baseline text-[11px] font-bold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
        >
          {position}
        </button>
      );
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {answer.answer.trim().length > 0 && (
        // The answer text
        <div>
          {answer.kind !== "chit_chat" && (
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
              {answer.kind === "product_help"
                ? "About AcademicOrbit"
                : answer.kind === "general_knowledge"
                  ? "General knowledge · not from the papers"
                  : answer.kind === "unclear"
                    ? "Needs a bit more"
                    : "Answer"}
            </p>
          )}
          {answer.kind === "research" ? (
            <p className="mt-2 text-[14.5px] leading-6 text-foreground">
              {renderAnswerText(answer.answer)}
            </p>
          ) : (
            <div
              className={`text-[14.5px] leading-6 text-foreground ${
                answer.kind === "chit_chat" ? "" : "mt-2"
              }`}
            >
              <RichText text={answer.answer} />
            </div>
          )}
        </div>
      )}

      {links.length > 0 && (
        // Links to pages of the site
        <div className="-mt-1 flex flex-wrap gap-1.5">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={onNavigate}
              className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
            >
              Go to {link.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ))}
        </div>
      )}

      {answer.papers.length > 0 && (
        // Papers found / cited (title, authors, year, journal, citations, PDF, DOI)
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {answer.papersPending ? "Papers found" : "Papers cited"}
          </p>

          <ol className="mt-2 flex flex-col gap-2">
            {answer.papers.map((paper, index) => (
              <li
                key={paper.id}
                ref={(node) => {
                  paperRefs.current[paper.id] = node;
                }}
                className="rounded-xl border border-border bg-card p-3"
              >
                <div className="flex gap-2.5">
                  <span className="mt-0.5 flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded bg-muted text-[11px] font-bold text-muted-foreground">
                    {index + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold leading-snug text-foreground">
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
                    </p>

                    <p className="mt-1 text-xs text-muted-foreground">
                      {paper.authors[0]?.name || "Unknown author"}
                      {paper.authors.length > 1 ? " et al." : ""}
                      {paper.year ? ` · ${paper.year}` : ""}
                      {paper.journal?.name ? ` · ${paper.journal.name}` : ""}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5">
                        <Quote className="h-3 w-3" aria-hidden="true" />
                        <span className="font-semibold text-foreground tabular-nums">
                          {paper.citationCount >= 1000
                            ? `${(paper.citationCount / 1000).toFixed(1)}k`
                            : paper.citationCount}
                        </span>
                        cited
                      </span>

                      {paper.journal?.twoYearMeanCitedness != null && (
                        <span
                          title="OpenAlex 2-year mean citedness — the open equivalent of Impact Factor, not the licensed Clarivate JIF."
                          className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5"
                        >
                          <BookOpen className="h-3 w-3" aria-hidden="true" />
                          <span className="font-semibold text-foreground tabular-nums">
                            {paper.journal.twoYearMeanCitedness.toFixed(1)}
                          </span>
                          impact
                        </span>
                      )}

                      {paper.isOpenAccess && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                          <Unlock className="h-3 w-3" aria-hidden="true" />
                          Open
                        </span>
                      )}
                    </div>

                    {(paper.pdfUrl || paper.doi) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {paper.pdfUrl && (
                          <a
                            href={paper.pdfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
                          >
                            <FileText className="h-3 w-3" aria-hidden="true" />
                            PDF
                          </a>
                        )}
                        {paper.doi && (
                          <a
                            href={`https://doi.org/${paper.doi}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted"
                          >
                            <ExternalLink
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            DOI
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {answer.members.length > 0 && (
        // AcademicOrbit members working on this (open their profile)
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Users className="h-3 w-3 text-primary" aria-hidden="true" />
            On AcademicOrbit
          </p>

          <ul className="mt-2 flex flex-col gap-2">
            {answer.members.map((member) => (
              <li key={member.id}>
                <Link
                  href={`/researchers/${member.id}`}
                  className="flex items-center gap-3 rounded-xl border border-border bg-card p-2.5 transition-colors hover:border-primary/50"
                >
                  {member.profilePicUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={member.profilePicUrl}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                      {member.fullName.slice(0, 2).toUpperCase()}
                    </span>
                  )}

                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-semibold text-foreground">
                        {member.fullName}
                      </span>
                      {member.mentorshipAvailable && (
                        <GraduationCap
                          className="h-3.5 w-3.5 shrink-0 text-primary"
                          aria-label="Open to mentoring"
                        />
                      )}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {member.department || member.userRole || "Researcher"}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {member.reason}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {answer.relatedQueries.length > 0 && (
        // Follow-up questions
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {answer.kind === "product_help" ? "You might also ask" : "Explore next"}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {answer.relatedQueries.map((query) => (
              <button
                key={query}
                type="button"
                onClick={() => onFollowUp(query)}
                className="rounded-lg border border-border px-2.5 py-1 text-xs text-foreground transition-colors hover:border-primary hover:text-primary"
              >
                {query}
              </button>
            ))}
          </div>
        </div>
      )}

      {answer.totalFound > answer.papers.length && (
        // See all matching works in Discover
        <Link
          href={`/discover?q=${encodeURIComponent(answer.searchedFor)}`}
          className="text-xs font-semibold text-primary hover:underline"
        >
          See all {answer.totalFound.toLocaleString()} matching works →
        </Link>
      )}
    </div>
  );
}

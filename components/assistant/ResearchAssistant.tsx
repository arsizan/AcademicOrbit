"use client";

// The AI assistant (round button at the bottom right of every page, signed-in members only). Sends the
// question to /api/assistant and shows the answer as it streams in (AssistantAnswerBlock). The
// conversation stays for this browser tab (sessionStorage). Mounted once in app/layout.tsx.

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type {
  AssistantAnswer,
  AssistantEvent,
  AssistantTurn,
} from "@/lib/ai/types";
import AssistantAnswerBlock from "./AssistantAnswerBlock";
import { Sparkles, X, ArrowUp, AlertCircle, Loader2, RotateCcw } from "lucide-react";

/** Example research questions in the empty panel. */
const RESEARCH_SUGGESTIONS = [
  "What are the main approaches to federated learning in healthcare?",
  "What datasets exist for Bangla sentiment analysis?",
];

/** A help question for the page the member is on. */
const PAGE_HELP: { prefix: string; question: string }[] = [
  { prefix: "/messages", question: "How do I edit or delete a message?" },
  { prefix: "/workspace", question: "How do I add a teammate to my workspace?" },
  { prefix: "/requests", question: "How do full paper access requests work?" },
  { prefix: "/profile", question: "How do I verify my ORCID iD?" },
  { prefix: "/settings", question: "How do I download my data?" },
  { prefix: "/mentorship", question: "How do I become a mentor?" },
  { prefix: "/network", question: "How do I start a chat with a connection?" },
  { prefix: "/researchers", question: "How do I connect with a researcher?" },
  { prefix: "/discover", question: "What does the impact number on a paper mean?" },
  { prefix: "/feed", question: "How do I share a paper but keep the full text on request?" },
];

/** Help suggestions for the current page (pathname). */
function helpSuggestions(pathname: string | null): string[] {
  const forPage =
    PAGE_HELP.find(({ prefix }) => pathname?.startsWith(prefix))?.question ??
    "How do I find a research collaborator here?";
  return [forPage, "What can people without an account see about me?"];
}

/** The last finished questions and answers (shortened), sent for follow-up questions. */
function recentTurns(turns: AssistantTurn[]) {
  return turns
    .filter((turn) => turn.status === "done" && turn.answer?.answer)
    .slice(-3)
    .map((turn) => ({
      question: turn.question.slice(0, 300),
      answer: (turn.answer?.answer ?? "").slice(0, 700),
    }));
}

/** Browser storage key of the conversation (sessionStorage: gone when the tab closes). */
const STORAGE_KEY = "academicorbit.assistant.v1";
/** At most this many questions are kept. */
const MAX_STORED_TURNS = 15;

/** Reads the kept conversation. */
function readStoredTurns(): AssistantTurn[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(
        (turn): turn is AssistantTurn =>
          Boolean(turn) &&
          typeof turn === "object" &&
          typeof (turn as AssistantTurn).id === "string" &&
          typeof (turn as AssistantTurn).question === "string" &&
          (turn as AssistantTurn).status !== "pending",
      )
      .slice(-MAX_STORED_TURNS);
  } catch {
    return [];
  }
}

/** Keeps the conversation (finished turns only). */
function writeStoredTurns(turns: AssistantTurn[]) {
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(
        turns.filter((turn) => turn.status !== "pending").slice(-MAX_STORED_TURNS),
      ),
    );
  } catch {
  }
}

/** The launcher button and the panel. */
export default function ResearchAssistant() {
  const pathname = usePathname();
  const aboveComposer = Boolean(pathname?.startsWith("/messages"));
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<AssistantTurn[]>(readStoredTurns);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const isMountedRef = useRef(true);
  const turnsRef = useRef(turns);

  // Keeps the newest turns in a ref.
  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  // Remembers whether the panel is still on the page.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Shows the assistant only while someone is signed in (follows sign-in / sign-out).
  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (active) setSignedIn(Boolean(data.session));
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (active) setSignedIn(Boolean(session));
      },
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Keeps the conversation in sessionStorage after each finished answer.
  useEffect(() => {
    if (turns.some((turn) => turn.status === "pending")) return;
    writeStoredTurns(turns);
  }, [turns]);

  // Escape closes the panel.
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Opening the panel puts the cursor in the question box.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const newest = turns[turns.length - 1];
  const scrollKey = [
    turns.length,
    newest?.status,
    newest?.stage ?? "",
    newest?.answer?.answer.length ?? 0,
    newest?.answer?.papers.length ?? 0,
    newest?.answer?.members.length ?? 0,
  ].join(":");

  // Scrolls to the newest answer.
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight });
  }, [scrollKey]);

  /** Asks a question. rawQuestion comes from the question box, a suggestion or a follow-up button. */
  const ask = useCallback(
    async (rawQuestion: string) => {
      const trimmed = rawQuestion.trim();
      if (!trimmed || busy) return;

      const turnId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      setQuestion("");
      setBusy(true);
      setTurns((previous) => [
        ...previous,
        { id: turnId, question: trimmed, status: "pending", answer: null, errorMessage: null },
      ]);

      const settle = (patch: Partial<AssistantTurn>) => {
        if (!isMountedRef.current) return;
        setTurns((previous) =>
          previous.map((turn) => (turn.id === turnId ? { ...turn, ...patch } : turn)),
        );
      };

      try {
        // 1. My access token (the API answers signed-in members only).
        const { data } = await supabase.auth.getSession();
        const accessToken = data.session?.access_token;

        if (!accessToken) {
          settle({
            status: "error",
            errorMessage: "Your session expired. Sign in again to keep asking.",
          });
          return;
        }

        // 2. Send the question, the page I am on and the last turns to /api/assistant.
        const response = await fetch("/api/assistant", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            question: trimmed,
            page: pathname ?? "",
            history: recentTurns(turnsRef.current),
          }),
        });

        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          settle({
            status: "error",
            errorMessage:
              payload?.error || "That did not work. Please try again.",
          });
          return;
        }

        if (!response.body) {
          settle({
            status: "error",
            errorMessage: "That did not work. Please try again.",
          });
          return;
        }

        let draft: AssistantAnswer | null = null;
        let settled = false;

        // 3. Each line of the answer stream is one event: status, papers, members, answer text, done or error.
        const handle = (event: AssistantEvent) => {
          switch (event.type) {
            case "status":
              settle({ stage: event.stage });
              return;

            case "papers":
              draft = {
                kind: "research",
                answer: "",
                papers: event.papers,
                papersPending: true,
                members: [],
                relatedQueries: [],
                totalFound: event.totalFound,
                searchedFor: event.searchedFor,
                diagnostics: { tookMs: 0, notes: [] },
              };
              settle({ answer: draft });
              return;

            case "members":
              if (!draft) return;
              draft = { ...draft, members: event.members };
              settle({ answer: draft });
              return;

            case "answer_progress":
              if (!draft) {
                if (!event.kind) return;
                draft = {
                  kind: event.kind,
                  answer: "",
                  papers: [],
                  members: [],
                  relatedQueries: [],
                  totalFound: 0,
                  searchedFor: "",
                  diagnostics: { tookMs: 0, notes: [] },
                };
              }
              draft = { ...draft, answer: event.text };
              settle({ answer: draft });
              return;

            case "done":
              settled = true;
              settle({ status: "done", answer: event.answer, stage: undefined });
              return;

            case "error":
              settled = true;
              settle({ status: "error", errorMessage: event.message });
              return;
          }
        };

        // 4. Read the stream and show each part as soon as it arrives.
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          let newline = buffer.indexOf("\n");
          while (newline !== -1) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            newline = buffer.indexOf("\n");

            if (!line) continue;

            try {
              handle(JSON.parse(line) as AssistantEvent);
            } catch {
            }
          }
        }

        if (!settled) {
          settle({
            status: "error",
            errorMessage: "The answer stopped partway. Please try again.",
          });
        }
      } catch {
        settle({
          status: "error",
          errorMessage: "Could not reach the assistant. Check your connection.",
        });
      } finally {
        if (isMountedRef.current) setBusy(false);
      }
    },
    [busy, pathname],
  );

  /** On a phone the panel covers the page, so it closes when one of its links is used. */
  const closeOnSmallScreen = useCallback(() => {
    if (window.matchMedia("(max-width: 639px)").matches) setOpen(false);
  }, []);

  if (!signedIn) return null;

  if (!open) {
    return (
      // Launcher button (bottom right)
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open the assistant"
        className={`fixed ${
          aboveComposer
            ? "bottom-[calc(5rem+env(safe-area-inset-bottom))] sm:bottom-[calc(6.5rem+env(safe-area-inset-bottom))] lg:bottom-28"
            : "bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-6"
        } right-4 lg:right-6 z-[90] flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:scale-100`}
      >
        <Sparkles className="h-6 w-6" aria-hidden="true" />
      </button>
    );
  }

  return (
    // The panel
    <div
      role="dialog"
      aria-modal="false"
      aria-label="AcademicOrbit Assistant"
      className="fixed inset-x-0 bottom-0 z-[90] flex h-[85vh] flex-col rounded-t-2xl border border-border bg-background shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[min(640px,80vh)] sm:w-[420px] sm:rounded-2xl"
    >
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <span className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
          <span className="text-sm font-semibold text-foreground">
            AcademicOrbit Assistant
          </span>
        </span>

        <span className="flex items-center gap-1">
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
              aria-label="Start a new conversation"
              title="Start a new conversation"
              className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close the assistant"
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </span>
      </header>

      {/* Conversation: welcome and suggestions, or the questions and answers */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
        {turns.length === 0 ? (
          <div>
            <p className="text-[15px] font-semibold text-foreground">
              How can I help?
            </p>
            <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
              Ask about any research topic: you get a short answer, the papers
              behind it and the people on AcademicOrbit working on it. Or ask how
              to do something here, like posting, requests, messages, workspaces
              or your profile.
            </p>

            {[
              { title: "Research", items: RESEARCH_SUGGESTIONS },
              { title: "Using AcademicOrbit", items: helpSuggestions(pathname) },
            ].map(({ title, items }) => (
              <div key={title}>
                <p className="mt-5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {title}
                </p>
                <div className="mt-2 flex flex-col gap-2">
                  {items.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => ask(suggestion)}
                      className="rounded-xl border border-border bg-card px-3 py-2.5 text-left text-[13px] text-foreground transition-colors hover:border-primary hover:text-primary"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {turns.map((turn) => (
              <div key={turn.id} className="flex flex-col gap-3">
                <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-[13.5px] text-primary-foreground">
                  {turn.question}
                </p>

                {turn.status === "pending" && (
                  <p
                    className="flex items-center gap-2 text-[13px] text-muted-foreground"
                    aria-live="polite"
                  >
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    {turn.stage === "searching"
                      ? "Searching the literature…"
                      : turn.stage === "writing"
                        ? "Writing the answer…"
                        : "Reading your question…"}
                  </p>
                )}

                {turn.answer && (
                  <AssistantAnswerBlock
                    answer={turn.answer}
                    onFollowUp={ask}
                    onNavigate={closeOnSmallScreen}
                  />
                )}

                {turn.status === "error" && (
                  <p className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    {turn.answer
                      ? "That answer stopped partway. What is above is what arrived."
                      : turn.errorMessage}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Question box and Send */}
      <form
        className="border-t border-border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
      >
        <div className="flex items-end gap-2 rounded-xl border border-border bg-card px-3 py-2 focus-within:border-primary">
          <label htmlFor="assistant-question" className="sr-only">
            Ask the assistant
          </label>
          <textarea
            id="assistant-question"
            ref={inputRef}
            rows={1}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                ask(question);
              }
            }}
            placeholder="Ask about research or using AcademicOrbit…"
            className="max-h-28 flex-1 resize-none bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground"
          />

          <button
            type="submit"
            disabled={busy || !question.trim()}
            aria-label="Send question"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-1.5 px-1 text-[11px] leading-4 text-muted-foreground">
          Answers can be wrong. Do not type passwords or private details.
        </p>
      </form>
    </div>
  );
}

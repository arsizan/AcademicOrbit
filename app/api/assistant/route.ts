// API: POST /api/assistant — the AI research assistant (the round button at the bottom right).
// Called by components/assistant/ResearchAssistant.tsx with { question, history, page }.
// Checks sign-in and the hourly limit, then answers platform questions from the platform guide
// or research questions from papers found on OpenAlex / Semantic Scholar, streamed back as NDJSON.

import { searchPapers } from "@/lib/scholar";
import { findMembersForTopic } from "@/lib/scholar/members";
import { writeResearchAnswer } from "@/lib/ai/researchAnswer";
import { classifyQuestion } from "@/lib/ai/intent";
import { readCachedAnswer, writeCachedAnswer } from "@/lib/ai/answerCache";
import { writeHelpAnswer } from "@/lib/ai/platformHelp";
import { describePage, pageKey } from "@/lib/ai/platformGuide";
import {
  SECRET_IN_QUESTION_REPLY,
  containsSecret,
  isFollowUp,
  readHistory,
  redactPartial,
  redactSecrets,
} from "@/lib/ai/safety";
import { AiError } from "@/lib/ai/provider";
import {
  checkRateLimit,
  createUserScopedClient,
  getUserFromRequest,
} from "@/lib/serverAuth";
import type { AssistantAnswer, AssistantEvent } from "@/lib/ai/types";

/** Runs on Node.js (needed by the AI and paper-search libraries). */
export const runtime = "nodejs";
/** Never cached: every question is answered fresh. */
export const dynamic = "force-dynamic";
/** Longest time (seconds) one answer may take on Vercel. */
export const maxDuration = 60;

/** Small helper: a JSON Response with a status code. Used for the error answers in POST(). */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/**
 * The assistant endpoint. request = the browser's POST from ResearchAssistant.tsx (Bearer token in the
 * Authorization header, question in the body). Steps: sign-in check (getUserFromRequest), rate limit
 * (15 questions/hour), safety checks (lib/ai/safety), route the question (lib/ai/intent), then stream
 * the answer blocks (platform help or a research answer with papers).
 */
export async function POST(request: Request) {
  const startedAt = Date.now();

  const user = await getUserFromRequest(request);
  if (!user) {
    return json({ error: "Sign in to use the research assistant." }, 401);
  }

  if (Number(request.headers.get("content-length") || 0) > 32_000) {
    return json({ error: "That request is too large." }, 413);
  }

  let question = "";
  let rawPage: unknown = null;
  let rawHistory: unknown = null;
  try {
    const body = (await request.json()) as {
      question?: unknown;
      page?: unknown;
      history?: unknown;
    };
    question = typeof body.question === "string" ? body.question.trim() : "";
    rawPage = body.page;
    rawHistory = body.history;
  } catch {
    return json({ error: "Could not read your question." }, 400);
  }

  if (!question) {
    return json({ error: "Ask a question to get started." }, 400);
  }

  if (question.length > 500) {
    return json({ error: "That question is too long. Keep it under 500 characters." }, 400);
  }

  if (containsSecret(question)) {
    const answer: AssistantAnswer = {
      kind: "product_help",
      answer: SECRET_IN_QUESTION_REPLY,
      papers: [],
      members: [],
      relatedQueries: [],
      links: [],
      totalFound: 0,
      searchedFor: "",
      diagnostics: { tookMs: Date.now() - startedAt, notes: ["secret in question: not sent"] },
    };
    const event: AssistantEvent = { type: "done", answer };
    return new Response(`${JSON.stringify(event)}\n`, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const page = describePage(rawPage);
  const history = isFollowUp(question) ? readHistory(rawHistory) : [];
  const cacheable = history.length === 0;
  const helpScope = `page:${pageKey(rawPage)}`;

  const cached = cacheable ? readCachedAnswer(question, ["any", helpScope]) : null;

  let rateLimitRemaining = "cached";

  if (!cached) {
    const limit = checkRateLimit(user.id, "assistant");

    if (!limit.allowed) {
      return json(
        {
          error: `You have used all 15 assistant questions for this hour. Try again in ${Math.ceil(
            limit.resetsInSeconds / 60,
          )} minutes.`,
        },
        429,
        { "Retry-After": String(limit.resetsInSeconds) },
      );
    }

    rateLimitRemaining = String(limit.remaining);
  }

  const notes: string[] = [];
  const encoder = new TextEncoder();

  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AssistantEvent) => {
        if (closed) return;

        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };

      const finish = () => {
        if (closed) return;
        closed = true;

        try {
          controller.close();
        } catch {
        }
      };

      const onAbort = () => {
        closed = true;
      };
      request.signal.addEventListener("abort", onAbort);

      const matchMembers = async (topic: string) => {
        try {
          const supabase = createUserScopedClient(user.accessToken);

          const { data: viewer } = await supabase
            .from("profiles")
            .select("department")
            .eq("id", user.id)
            .maybeSingle();

          return await findMembersForTopic({
            supabase,
            query: topic,
            excludeUserId: user.id,
            viewerDepartment:
              (viewer as { department?: string | null } | null)?.department ??
              null,
          });
        } catch (error) {
          notes.push("member matching unavailable");
          console.error("ASSISTANT MEMBER MATCH FAILED:", error);
          return [];
        }
      };

      try {
        if (cached) {
          if (cached.papers.length > 0) {
            send({
              type: "papers",
              papers: cached.papers,
              totalFound: cached.totalFound,
              searchedFor: cached.searchedFor,
            });
          }

          const members =
            cached.kind === "research"
              ? await matchMembers(cached.searchedFor)
              : [];

          send({
            type: "done",
            answer: {
              ...cached,
              members,
              diagnostics: {
                tookMs: Date.now() - startedAt,
                notes: [...notes, "answered from cache"],
              },
            },
          });

          finish();
          return;
        }

        send({ type: "status", stage: "routing" });

        const routed = await classifyQuestion(question, history);
        if (routed.degraded) notes.push("routing unavailable — searched anyway");
        if (history.length > 0) notes.push(`follow-up: ${history.length} earlier turn(s) sent`);

        if (routed.intent === "product_help") {
          send({ type: "status", stage: "writing" });

          let help: Awaited<ReturnType<typeof writeHelpAnswer>>;
          try {
            help = await writeHelpAnswer({
              question,
              page,
              history,
              onPartial: (text) =>
                send({ type: "answer_progress", kind: "product_help", text }),
            });
          } catch (error) {
            if (!routed.reply) throw error;
            console.error(
              "ASSISTANT HELP FAILED:",
              error instanceof AiError ? `${error.status} ${error.message}` : error,
            );
            notes.push("help writer unavailable — short answer");
            help = { answer: routed.reply, links: [], followUps: [] };
          }

          const helpAnswer = {
            kind: "product_help" as const,
            answer: help.answer,
            papers: [],
            relatedQueries: help.followUps,
            links: help.links,
            totalFound: 0,
            searchedFor: question,
          };

          if (cacheable) writeCachedAnswer(question, helpAnswer, helpScope);

          send({
            type: "done",
            answer: {
              ...helpAnswer,
              members: [],
              diagnostics: {
                tookMs: Date.now() - startedAt,
                notes: [...notes, "intent: product_help"],
              },
            },
          });

          finish();
          return;
        }

        if (routed.intent !== "research") {
          const kind: AssistantAnswer["kind"] =
            routed.intent === "general_knowledge"
              ? "general_knowledge"
              : routed.intent === "chit_chat"
                ? "chit_chat"
                : "unclear";

          const shortAnswer = {
            kind,
            answer: redactSecrets(routed.reply),
            papers: [],
            relatedQueries: routed.relatedQueries,
            totalFound: 0,
            searchedFor: question,
          };

          if (cacheable) writeCachedAnswer(question, shortAnswer);

          send({
            type: "done",
            answer: {
              ...shortAnswer,
              members: [],
              diagnostics: {
                tookMs: Date.now() - startedAt,
                notes: [...notes, `intent: ${routed.intent}`],
              },
            },
          });

          finish();
          return;
        }

        send({ type: "status", stage: "searching" });

        const search = await searchPapers(routed.searchQuery, { perPage: 40 });
        notes.push(...search.diagnostics.notes);

        if (search.papers.length === 0) {
          send({
            type: "done",
            answer: {
              kind: "unclear",
              answer: `I could not find any papers on "${routed.searchQuery}". Try different words, or a broader topic.`,
              papers: [],
              members: [],
              relatedQueries: [],
              totalFound: 0,
              searchedFor: routed.searchQuery,
              diagnostics: {
                tookMs: Date.now() - startedAt,
                notes: [...notes, "no matches"],
              },
            },
          });

          finish();
          return;
        }

        send({
          type: "papers",
          papers: search.papers.slice(0, 8),
          totalFound: search.totalFound,
          searchedFor: routed.searchQuery,
        });

        let members: AssistantAnswer["members"] = [];

        const membersDone = matchMembers(routed.searchQuery).then((found) => {
          members = found;
          if (found.length > 0) send({ type: "members", members: found });
        });

        send({ type: "status", stage: "writing" });

        const written = await writeResearchAnswer(
          history.length > 0
            ? `${question} (a follow-up; the search was for: ${routed.searchQuery})`
            : question,
          search.papers,
          (textSoFar) => send({ type: "answer_progress", text: redactPartial(textSoFar) }),
        );

        await membersDone;

        if (written.droppedCitations > 0) {
          notes.push(
            `${written.droppedCitations} invented citation(s) removed before display`,
          );
          console.warn(
            `ASSISTANT: dropped ${written.droppedCitations} invalid citation(s) (question of ${question.length} characters)`,
          );
        }

        const finalAnswer = {
          kind: written.kind,
          answer: redactSecrets(written.answer),
          papers: written.citedPapers,
          relatedQueries: written.relatedQueries.map(redactSecrets),
          totalFound: search.totalFound,
          searchedFor: routed.searchQuery,
        };

        if (cacheable) writeCachedAnswer(question, finalAnswer);

        send({
          type: "done",
          answer: {
            ...finalAnswer,
            members,
            diagnostics: { tookMs: Date.now() - startedAt, notes },
          },
        });
      } catch (error) {
        console.error("ASSISTANT FAILED:", error);

        const status = error instanceof AiError ? error.status : 502;

        send({
          type: "error",
          message:
            status === 429
              ? "The assistant has used up its AI quota for now. Search still works from the Discover page."
              : status === 504
                ? "That took too long. Try a shorter question."
                : "Something went wrong answering that. Please try again.",
        });
      } finally {
        request.signal.removeEventListener("abort", onAbort);
        finish();
      }
    },

    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
      "X-RateLimit-Remaining": rateLimitRemaining,
    },
  });
}

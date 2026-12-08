// AI assistant: turns the papers found for a question into a written answer with citations [1], [2].
// The model cites papers by their number in the list (not by id), and every citation is checked:
// a number that points at no paper is dropped, never guessed.

import { generateStructured, generateStructuredStream } from "./provider";
import type { Paper } from "@/lib/scholar/types";
import type { AnswerKind } from "./types";

/** The research assistant's instructions (answer only from the given papers). */
const SYSTEM = `You are the research assistant inside AcademicOrbit, an academic
collaboration platform used mainly by undergraduate and postgraduate students.

You will be given a user's question and a numbered list of real papers retrieved
from OpenAlex. Write a short, direct answer to the question using ONLY those
papers.

Rules you must follow:
- Ground every factual claim in the numbered papers. Cite as [1], [2], and so on,
  matching the numbers you were given.
- Never mention a paper that is not in the list. Never invent a title, author,
  finding or number.
- If the papers do not actually answer the question, say so plainly in one or two
  sentences instead of padding.
- Write for a student who is new to the field: plain language, no jargon you do
  not explain, 3 to 5 sentences.
- Do not open with pleasantries, do not restate the question, do not offer to
  help further. Start with the substance.
- If the question is about using AcademicOrbit itself (posting a paper, finding
  collaborators, requesting access) rather than about research, set kind to
  "product_help" and answer briefly from general knowledge with no citations.
- If the question is too vague to search, set kind to "unclear" and say what
  detail would help.`;

/** Shape of the answer: kind, text, cited paper numbers, related questions. */
const TOOL = {
  name: "present_research_answer",
  description:
    "Present the answer to the user's research question, grounded in the numbered papers provided.",
  input_schema: {
    type: "object",
    properties: {
      answer: {
        type: "string",
        description:
          "3-5 sentences answering the question, with [n] citation markers matching the numbered papers. No preamble.",
      },
      kind: {
        type: "string",
        enum: ["research", "product_help", "unclear"],
        description:
          "research = answered from the papers; product_help = about using AcademicOrbit; unclear = question too vague to search.",
      },
      cited_papers: {
        type: "array",
        items: { type: "integer" },
        description:
          "The paper numbers actually cited in the answer, in the order they first appear. Empty for product_help or unclear.",
      },
      related_queries: {
        type: "array",
        items: { type: "string" },
        description:
          "2 to 4 short follow-up searches a curious reader would run next. Plain search phrases, not questions.",
      },
    },
    required: ["answer", "kind", "cited_papers", "related_queries"],
  },
} as const;

/** The model's raw answer. */
type RawAnswer = {
  kind?: string;
  answer?: string;
  cited_papers?: unknown;
  related_queries?: unknown;
};

/** An abstract cut short, so twelve of them fit in one request. */
function abstractFor(paper: Paper): string {
  const text = paper.tldr || paper.abstract || "";
  return text.length > 900 ? `${text.slice(0, 900)}…` : text;
}

/** The question and the numbered list of papers (title, authors, year, journal, summary). */
function buildUserMessage(question: string, papers: Paper[]): string {
  const list = papers
    .map((paper, index) => {
      const authors = paper.authors
        .slice(0, 3)
        .map((author) => author.name)
        .join(", ");

      return [
        `[${index + 1}] ${paper.title}`,
        `Authors: ${authors || "unknown"}${paper.authors.length > 3 ? " et al." : ""}`,
        `Year: ${paper.year ?? "unknown"} | Venue: ${paper.journal?.name ?? "unknown"} | Citations: ${paper.citationCount}`,
        `Summary: ${abstractFor(paper) || "(no abstract available)"}`,
      ].join("\n");
    })
    .join("\n\n");

  return `Question: ${question}\n\nPapers:\n\n${list}`;
}

/** The checked answer: text, cited papers, related questions, dropped citations. */
export type ResearchAnswer = {
  kind: AnswerKind;
  answer: string;
  citedPapers: Paper[];
  relatedQueries: string[];
  droppedCitations: number;
};

/** Kinds the model may report. */
const VALID_KINDS: AnswerKind[] = ["research", "product_help", "unclear"];

/** Hides [n] while the text is still arriving (they are renumbered at the end). */
function stripCitationMarkers(text: string): string {
  return tidy(
    text
      .replace(CITATION_MARKER, "")
      .replace(/\s*\[[\d,\s]*$/, ""),
  );
}

/**
 * Writes the answer from the first 12 papers. question / papers come from app/api/assistant/route.ts;
 * onPartial gets the text as it is written.
 */
export async function writeResearchAnswer(
  question: string,
  papers: Paper[],
  onPartial?: (textSoFar: string) => void,
): Promise<ResearchAnswer> {
  const shortlist = papers.slice(0, 12);

  const request = {
    system: SYSTEM,
    userMessage: buildUserMessage(question, shortlist),
    tool: TOOL as unknown as {
      name: string;
      description: string;
      input_schema: Record<string, unknown>;
    },
  };

  const raw = onPartial
    ? await generateStructuredStream<RawAnswer>({
        ...request,
        partialField: "answer",
        onPartial: (text) => onPartial(stripCitationMarkers(text)),
      })
    : await generateStructured<RawAnswer>(request);

  const kind: AnswerKind =
    typeof raw.kind === "string" && (VALID_KINDS as string[]).includes(raw.kind)
      ? (raw.kind as AnswerKind)
      : "research";

  const answerText =
    typeof raw.answer === "string" && raw.answer.trim()
      ? raw.answer.trim()
      : "I could not put together an answer from the papers I found.";

  /**
   * Check: a citation must point at one of the given papers. The [n] in the text decide which papers are
   * cited (the model's own list only when the text has none).
   */
  const inRange = (index: number) =>
    Number.isInteger(index) && index >= 1 && index <= shortlist.length;

  /** Each number once. */
  const unique = (indexes: number[]) => [...new Set(indexes)];

  const markersInText = extractMarkerIndexes(answerText);
  const listedByModel = (Array.isArray(raw.cited_papers) ? raw.cited_papers : [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));

  const fromText = unique(markersInText.filter(inRange));
  const fromList = unique(listedByModel.filter(inRange));

  const citedOriginalIndexes = fromText.length > 0 ? fromText : fromList;
  const citedPapers: Paper[] = citedOriginalIndexes.map(
    (index) => shortlist[index - 1],
  );

  const dropped =
    unique(markersInText).filter((index) => !inRange(index)).length +
    unique(listedByModel).filter((index) => !inRange(index)).length;

  const relatedQueries = (
    Array.isArray(raw.related_queries) ? raw.related_queries : []
  )
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 2 && item.length < 120)
    .slice(0, 4);

  return {
    kind,
    answer: renumberCitations(answerText, citedOriginalIndexes),
    citedPapers,
    relatedQueries,
    droppedCitations: dropped,
  };
}

/** One citation marker: [3], also [3, 7]. */
const CITATION_MARKER = /\s*\[\s*(\d+(?:\s*,\s*\d+)*)\s*\]/g;

/** All numbers in the [n] markers of the answer. */
function extractMarkerIndexes(answer: string): number[] {
  const found: number[] = [];

  for (const match of answer.matchAll(CITATION_MARKER)) {
    for (const part of match[1].split(",")) {
      const index = Number(part.trim());
      if (Number.isInteger(index)) found.push(index);
    }
  }

  return found;
}

/** Cleans up spaces left where markers were removed. */
function tidy(text: string): string {
  return text
    .replace(/ {2,}/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
}

/** Renumbers [n] to match the papers shown (2, 5, 9 -> 1, 2, 3); markers of dropped papers are removed. */
function renumberCitations(
  answer: string,
  citedOriginalIndexes: number[],
): string {
  const mapping = new Map<number, number>();
  citedOriginalIndexes.forEach((original, position) => {
    mapping.set(original, position + 1);
  });

  return tidy(
    answer.replace(CITATION_MARKER, (_match, group: string) => {
      const renumbered = group
        .split(",")
        .map((part) => mapping.get(Number(part.trim())))
        .filter((value): value is number => typeof value === "number");

      if (renumbered.length === 0) return "";

      return ` ${renumbered.map((value) => `[${value}]`).join("")}`;
    }),
  );
}

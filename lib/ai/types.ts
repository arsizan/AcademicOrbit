// AI assistant: shapes of the answer sent to the browser. The answer is blocks (text, papers, members,
// links, follow-ups), not one blob of chat text.

import type { Paper } from "@/lib/scholar/types";

/** An AcademicOrbit member working on the topic, with why they match. */
export type MemberMatch = {
  id: string;
  fullName: string;
  department: string | null;
  userRole: string | null;
  academicLevel: string | null;
  profilePicUrl: string | null;
  reason: string;
  matchingPostCount: number;
  mentorshipAvailable: boolean;
};

/** A page of the site offered under a help answer (always from HELP_LINKS). */
export type HelpLink = { href: string; label: string };

/** What kind of answer it is (decides how it is drawn). */
export type AnswerKind =
  | "research"
  | "product_help"
  | "general_knowledge"
  | "chit_chat"
  | "unclear";

/** One complete answer. */
export type AssistantAnswer = {
  kind: AnswerKind;
  answer: string;
  papers: Paper[];
  papersPending?: boolean;
  members: MemberMatch[];
  relatedQueries: string[];
  links?: HelpLink[];
  totalFound: number;
  searchedFor: string;
  diagnostics: {
    tookMs: number;
    notes: string[];
  };
};

/** One question and its answer in the panel. */
export type AssistantTurn = {
  id: string;
  question: string;
  status: "pending" | "done" | "error";
  answer: AssistantAnswer | null;
  errorMessage: string | null;
  stage?: AssistantStage;
};

/** routing, searching or writing (shown while waiting). */
export type AssistantStage = "routing" | "searching" | "writing";

/** One line of the answer stream from /api/assistant (JSON per line). */
export type AssistantEvent =
  | { type: "status"; stage: AssistantStage }
  | {
      type: "papers";
      papers: Paper[];
      totalFound: number;
      searchedFor: string;
    }
  | { type: "members"; members: MemberMatch[] }
  | { type: "answer_progress"; text: string; kind?: AnswerKind }
  | { type: "done"; answer: AssistantAnswer }
  | { type: "error"; message: string };

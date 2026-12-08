// AI assistant: remembers recent answers for 1 hour, so the same question asked again costs no model
// request (the free tier allows a fixed number per day). Server memory only: it empties when the server
// restarts. Used by app/api/assistant/route.ts.

import type { AssistantAnswer } from "./types";

/** A finished answer that can be reused. */
export type CachedAnswer = Omit<AssistantAnswer, "members" | "diagnostics">;

/** A cached answer with its expiry time. */
type Entry = { value: CachedAnswer; expiresAt: number };

/** An answer is reused for 1 hour. */
const TTL_MS = 60 * 60 * 1000;
/** At most 40 answers are kept (the one used longest ago goes first). */
const MAX_ENTRIES = 40;

/** The cached answers by key. */
const cache = new Map<string, Entry>();

/**
 * Cache key: provider + scope + the question (lower case, single spaces). scope "any" = a research answer
 * (same on every page); "page:messages" = a help answer for that page only.
 */
function keyFor(question: string, scope: string): string {
  return `${process.env.AI_PROVIDER || "gemini"}:${scope}:${question
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()}`;
}

/** One cached answer, or null when missing or expired (a hit counts as recently used). */
function readOne(key: string): CachedAnswer | null {
  const hit = cache.get(key);

  if (!hit) return null;

  if (hit.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }

  cache.delete(key);
  cache.set(key, hit);

  return hit.value;
}

/** The first cached answer for this question in any of the scopes, in order. */
export function readCachedAnswer(question: string, scopes: string[] = ["any"]): CachedAnswer | null {
  for (const scope of scopes) {
    const hit = readOne(keyFor(question, scope));
    if (hit) return hit;
  }
  return null;
}

/** Keeps an answer for the question and scope. */
export function writeCachedAnswer(question: string, value: CachedAnswer, scope = "any") {
  const key = keyFor(question, scope);
  cache.delete(key);
  cache.set(key, { value, expiresAt: Date.now() + TTL_MS });

  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

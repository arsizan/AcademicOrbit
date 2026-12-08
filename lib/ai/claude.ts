// Anthropic Claude adapter: the second AI provider (not the default; set AI_PROVIDER=anthropic and
// ANTHROPIC_API_KEY on the server). The key is read only on the server, never in the browser.

import {
  AiError,
  providerErrorForLog,
  type GenerateArgs,
  type GenerateStreamArgs,
} from "./errors";

/** Anthropic Messages API address. */
const API_URL = "https://api.anthropic.com/v1/messages";
/** API version header. */
const API_VERSION = "2023-06-01";
/** Model name (ANTHROPIC_MODEL, default claude-haiku-4-5). */
const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-4-5";

/** One block of Claude's reply. */
type ContentBlock = { type: string; name?: string; input?: unknown };

/**
 * Asks Claude to fill in the tool's schema (a forced tool call) and returns that object, so the reply is
 * always valid JSON. Called through lib/ai/provider.ts.
 */
export async function generateStructured<T>({
  system,
  userMessage,
  tool,
  maxTokens = 1400,
  timeoutMs = 30000,
  model,
  temperature,
}: GenerateArgs): Promise<T> {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    throw new AiError("ANTHROPIC_API_KEY is not set on the server", 500);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": API_VERSION,
      },
      body: JSON.stringify({
        model: model || MODEL,
        max_tokens: maxTokens,
        ...(temperature === undefined ? {} : { temperature }),
        system,
        tools: [tool],
        tool_choice: { type: "tool", name: tool.name },
        messages: [{ role: "user", content: userMessage }],
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error("CLAUDE API ERROR:", response.status, providerErrorForLog(detail));
      throw new AiError(`Claude returned ${response.status}`, response.status);
    }

    const payload = (await response.json()) as { content?: ContentBlock[] };
    const block = (payload.content || []).find(
      (item) => item.type === "tool_use" && item.name === tool.name,
    );

    if (!block || typeof block.input !== "object" || block.input === null) {
      throw new AiError("Claude did not return the expected structure", 502);
    }

    return block.input as T;
  } catch (error) {
    if (error instanceof AiError) throw error;

    if (error instanceof Error && error.name === "AbortError") {
      throw new AiError("Claude timed out", 504);
    }

    throw new AiError("Could not reach Claude", 502);
  } finally {
    clearTimeout(timer);
  }
}

/** Same answer, reported once at the end (this provider does not stream). */
export async function generateStructuredStream<T>({
  partialField,
  onPartial,
  ...args
}: GenerateStreamArgs): Promise<T> {
  const result = await generateStructured<T>(args);

  const value = (result as Record<string, unknown>)[partialField];
  if (typeof value === "string") onPartial(value);

  return result;
}

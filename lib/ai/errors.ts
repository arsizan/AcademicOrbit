// One error type and the request shapes for every AI provider (Gemini, Claude). The API route only
// ever sees AiError, so changing provider changes nothing above.

/** An AI error with an HTTP status for the route (e.g. 429 out of quota, 500 no key, 502 bad reply). */
export class AiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AiError";
    this.status = status;
  }
}

/**
 * What to write in the server log about a provider's error reply: in production only the error code
 * (the body can repeat the user's question).
 */
export function providerErrorForLog(body: string): string {
  if (process.env.NODE_ENV !== "production") return body.slice(0, 500);

  try {
    const parsed = JSON.parse(body) as {
      error?: { status?: string; type?: string; code?: string | number };
    };
    const error = parsed.error;
    return String(error?.status || error?.type || error?.code || "no error code");
  } catch {
    return "error body is not JSON";
  }
}

/** The answer's shape (name, description, JSON schema) every adapter accepts. */
export type ToolSpec = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
};

/** One request: system prompt, user message, tool, limits, model, temperature. */
export type GenerateArgs = {
  system: string;
  userMessage: string;
  tool: ToolSpec;
  maxTokens?: number;
  timeoutMs?: number;
  model?: string;
  temperature?: number;
};

/** The same, plus the field to stream (partialField) and onPartial for the text so far. */
export type GenerateStreamArgs = GenerateArgs & {
  partialField: string;
  onPartial: (textSoFar: string) => void;
};

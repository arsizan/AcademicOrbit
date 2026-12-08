// Google Gemini adapter (the default AI provider). Plain fetch to the REST API with a JSON response
// schema, so the reply always matches the answer's shape. GEMINI_API_KEY is read only on the server.
// When a model is out of free quota, the next model in GEMINI_MODEL's list is tried (lib/ai/modelRotation.ts).

import {
  AiError,
  providerErrorForLog,
  type GenerateArgs,
  type GenerateStreamArgs,
} from "./errors";
import {
  availableModels,
  markRateLimited,
  parseModelChain,
  parseRetryAfterSeconds,
} from "./modelRotation";

/** Gemini API address. */
const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

/** Default model: flash-lite (more free requests per day than flash, enough for summarising abstracts). */
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

/** Models to try in order (GEMINI_MODEL, comma separated, or the default). */
const MODEL_CHAIN = parseModelChain(process.env.GEMINI_MODEL, DEFAULT_MODEL);

/** The model list for one call (a call may ask for another model, e.g. the fast router). */
function chainFor(override?: string): string[] {
  return override ? parseModelChain(override, DEFAULT_MODEL) : MODEL_CHAIN;
}

/** Schema keys Gemini accepts (it rejects unknown ones). */
const ALLOWED_SCHEMA_KEYS = new Set([
  "type",
  "format",
  "description",
  "nullable",
  "enum",
  "items",
  "properties",
  "required",
  "minItems",
  "maxItems",
  "propertyOrdering",
]);

/** Copies our JSON schema with only the keys Gemini accepts. */
function toGeminiSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toGeminiSchema);
  if (typeof node !== "object" || node === null) return node;

  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (!ALLOWED_SCHEMA_KEYS.has(key)) continue;

    if (key === "properties" && typeof value === "object" && value !== null) {
      const props: Record<string, unknown> = {};
      for (const [name, child] of Object.entries(
        value as Record<string, unknown>,
      )) {
        props[name] = toGeminiSchema(child);
      }
      out[key] = props;

      out.propertyOrdering = Object.keys(props);
    } else if (key === "items") {
      out[key] = toGeminiSchema(value);
    } else {
      out[key] = value;
    }
  }

  return out;
}

/** The JSON object in the model's reply (also when it is wrapped in ```json). */
function parseJsonObject(text: string): unknown {
  const trimmed = text.trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");

    if (start === -1 || end <= start) {
      throw new AiError("The model did not return JSON", 502);
    }

    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      throw new AiError("The model returned malformed JSON", 502);
    }
  }
}

/** Part of a Gemini reply. */
type GeminiPart = { text?: string };
/** One reply candidate. */
type GeminiCandidate = {
  content?: { parts?: GeminiPart[] };
  finishReason?: string;
};
/** Gemini's response body. */
type GeminiResponse = {
  candidates?: GeminiCandidate[];
  promptFeedback?: { blockReason?: string };
};

/** GEMINI_API_KEY from the server environment (error 500 when it is not set). */
function requireKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AiError("GEMINI_API_KEY is not set on the server", 500);
  }
  return apiKey;
}

/** Request settings: JSON output with our schema, max length, temperature. */
function buildGenerationConfig(
  tool: GenerateArgs["tool"],
  maxTokens: number,
  temperature = 0.2,
): Record<string, unknown> {
  const config: Record<string, unknown> = {
    responseMimeType: "application/json",
    responseSchema: toGeminiSchema(tool.input_schema),
    maxOutputTokens: maxTokens,
    temperature,
  };

  const thinkingBudget = process.env.GEMINI_THINKING_BUDGET;
  if (thinkingBudget !== undefined && thinkingBudget !== "") {
    config.thinkingConfig = { thinkingBudget: Number(thinkingBudget) };
  }

  return config;
}

/** Turns a failed reply into an AiError; on 429 (quota) the model is marked as resting. */
async function toApiError(
  response: Response,
  modelId: string,
  label: string,
): Promise<AiError> {
  const detail = await response.text();
  console.error(`${label}:`, response.status, providerErrorForLog(detail));

  if (response.status === 429) {
    markRateLimited(
      modelId,
      parseRetryAfterSeconds(detail, response.headers.get("retry-after")),
    );
  }

  return new AiError(`Gemini returned ${response.status}`, response.status);
}

/** Tries each model in turn, moving on only when one is out of quota (other errors stop at once). */
async function withRotation<T>(
  chain: string[],
  attempt: (modelId: string) => Promise<T>,
): Promise<T> {
  const candidates = availableModels(chain);
  let lastError: AiError = new AiError("No Gemini model available", 502);

  for (const modelId of candidates) {
    try {
      return await attempt(modelId);
    } catch (error) {
      if (!(error instanceof AiError)) throw error;

      lastError = error;
      if (error.status !== 429) throw error;
    }
  }

  throw lastError;
}

/** One request: returns the object the model filled in. Called through lib/ai/provider.ts. */
export async function generateStructured<T>({
  system,
  userMessage,
  tool,
  maxTokens = 4096,
  timeoutMs = 20000,
  model,
  temperature,
}: GenerateArgs): Promise<T> {
  const apiKey = requireKey();

  return withRotation(chainFor(model), async (modelId) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(
        `${BASE_URL}/models/${encodeURIComponent(modelId)}:generateContent`,
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: userMessage }] }],
            generationConfig: buildGenerationConfig(tool, maxTokens, temperature),
          }),
        },
      );

      if (!response.ok) {
        throw await toApiError(response, modelId, "GEMINI API ERROR");
      }

      const payload = (await response.json()) as GeminiResponse;

      if (payload.promptFeedback?.blockReason) {
        throw new AiError(
          `Gemini blocked the request (${payload.promptFeedback.blockReason})`,
          400,
        );
      }

      const candidate = payload.candidates?.[0];
      const text = (candidate?.content?.parts || [])
        .map((part) => part.text || "")
        .join("")
        .trim();

      if (!text) {
        const reason = candidate?.finishReason || "no candidate";
        console.error("GEMINI EMPTY RESPONSE:", modelId, reason);

        throw new AiError(
          reason === "MAX_TOKENS"
            ? "Gemini ran out of output budget before answering"
            : "Gemini returned no usable content",
          502,
        );
      }

      const parsed = parseJsonObject(text);

      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        throw new AiError("Gemini did not return the expected structure", 502);
      }

      return parsed as T;
    } catch (error) {
      if (error instanceof AiError) throw error;

      if (error instanceof Error && error.name === "AbortError") {
        throw new AiError("Gemini timed out", 504);
      }

      throw new AiError("Could not reach Gemini", 502);
    } finally {
      clearTimeout(timer);
    }
  });
}

/** Reads one text field out of JSON that is still arriving (so the answer can be shown as it is written). */
export function extractPartialString(prefix: string, field: string): string {
  const key = `"${field}"`;
  const keyAt = prefix.indexOf(key);
  if (keyAt === -1) return "";

  let i = keyAt + key.length;

  while (i < prefix.length && /\s/.test(prefix[i])) i += 1;
  if (prefix[i] !== ":") return "";
  i += 1;
  while (i < prefix.length && /\s/.test(prefix[i])) i += 1;
  if (prefix[i] !== '"') return "";
  i += 1;

  let out = "";

  while (i < prefix.length) {
    const char = prefix[i];

    if (char === '"') return out;
    if (char !== "\\") {
      out += char;
      i += 1;
      continue;
    }

    if (i + 1 >= prefix.length) return out;

    const next = prefix[i + 1];

    if (next === "u") {
      const hex = prefix.slice(i + 2, i + 6);
      if (hex.length < 4) return out;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 6;
      continue;
    }

    const simple: Record<string, string> = {
      n: "\n",
      t: "\t",
      r: "\r",
      b: "\b",
      f: "\f",
      '"': '"',
      "\\": "\\",
      "/": "/",
    };

    out += simple[next] ?? next;
    i += 2;
  }

  return out;
}

/** The same request, streamed: onPartial gets the answer text so far, the full object comes at the end. */
export async function generateStructuredStream<T>({
  system,
  userMessage,
  tool,
  maxTokens = 4096,
  timeoutMs = 20000,
  model,
  temperature,
  partialField,
  onPartial,
}: GenerateStreamArgs): Promise<T> {
  const apiKey = requireKey();

  return withRotation(chainFor(model), async (modelId) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(
        `${BASE_URL}/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`,
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: userMessage }] }],
            generationConfig: buildGenerationConfig(tool, maxTokens, temperature),
          }),
        },
      );

      if (!response.ok) {
        throw await toApiError(response, modelId, "GEMINI STREAM ERROR");
      }

      if (!response.body) {
        throw new AiError("Gemini returned no stream", 502);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      let buffer = "";
      let json = "";
      let lastSent = "";
      let finishReason = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        let newline = buffer.indexOf("\n");
        while (newline !== -1) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf("\n");

          if (!line.startsWith("data:")) continue;

          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;

          let chunk: GeminiResponse;
          try {
            chunk = JSON.parse(payload) as GeminiResponse;
          } catch {
            continue;
          }

          if (chunk.promptFeedback?.blockReason) {
            throw new AiError(
              `Gemini blocked the request (${chunk.promptFeedback.blockReason})`,
              400,
            );
          }

          const candidate = chunk.candidates?.[0];
          if (candidate?.finishReason) finishReason = candidate.finishReason;

          json += (candidate?.content?.parts || [])
            .map((part) => part.text || "")
            .join("");

          const soFar = extractPartialString(json, partialField);
          if (soFar !== lastSent) {
            lastSent = soFar;
            onPartial(soFar);
          }
        }
      }

      if (!json.trim()) {
        console.error(
          "GEMINI STREAM EMPTY:",
          modelId,
          finishReason || "no candidate",
        );
        throw new AiError(
          finishReason === "MAX_TOKENS"
            ? "Gemini ran out of output budget before answering"
            : "Gemini returned no usable content",
          502,
        );
      }

      try {
        const parsed = parseJsonObject(json);

        if (
          typeof parsed !== "object" ||
          parsed === null ||
          Array.isArray(parsed)
        ) {
          throw new AiError("Gemini did not return the expected structure", 502);
        }

        return parsed as T;
      } catch (error) {
        const salvaged = extractPartialString(json, partialField);

        if (!salvaged.trim()) throw error;

        console.warn(
          `GEMINI STREAM TRUNCATED on ${modelId} (${finishReason || "no finishReason"}) — keeping ${salvaged.length} chars`,
        );

        return { [partialField]: salvaged } as T;
      }
    } catch (error) {
      if (error instanceof AiError) throw error;

      if (error instanceof Error && error.name === "AbortError") {
        throw new AiError("Gemini timed out", 504);
      }

      throw new AiError("Could not reach Gemini", 502);
    } finally {
      clearTimeout(timer);
    }
  });
}

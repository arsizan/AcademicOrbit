// The one place that picks the AI provider: AI_PROVIDER = gemini (default) or anthropic. Everything else
// imports from here and knows nothing about the provider.

import {
  AiError,
  type GenerateArgs,
  type GenerateStreamArgs,
} from "./errors";
import {
  generateStructured as gemini,
  generateStructuredStream as geminiStream,
} from "./gemini";
import {
  generateStructured as anthropic,
  generateStructuredStream as anthropicStream,
} from "./claude";

export { AiError };
export type { GenerateArgs, GenerateStreamArgs, ToolSpec } from "./errors";

/** The chosen provider (AI_PROVIDER, default gemini). */
const PROVIDER = (process.env.AI_PROVIDER || "gemini").toLowerCase();

/** The provider's name. */
export function activeProvider(): string {
  return PROVIDER;
}

/** Sends a request to the chosen provider. */
export function generateStructured<T>(args: GenerateArgs): Promise<T> {
  switch (PROVIDER) {
    case "gemini":
      return gemini<T>(args);
    case "anthropic":
    case "claude":
      return anthropic<T>(args);
    default:
      return Promise.reject(
        new AiError(`Unknown AI_PROVIDER: ${PROVIDER}`, 500),
      );
  }
}

/** Sends a streamed request to the chosen provider (the text the user watches arrive). */
export function generateStructuredStream<T>(
  args: GenerateStreamArgs,
): Promise<T> {
  switch (PROVIDER) {
    case "gemini":
      return geminiStream<T>(args);
    case "anthropic":
    case "claude":
      return anthropicStream<T>(args);
    default:
      return Promise.reject(new AiError(`Unknown AI_PROVIDER: ${PROVIDER}`, 500));
  }
}

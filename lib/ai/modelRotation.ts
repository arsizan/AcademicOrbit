// AI models out of free quota: which model to try next. A model that just returned 429 rests for a
// while (Google's "retry in ..." time, at most 30 minutes) instead of being asked again at once.

/** Until when each model rests. */
const cooldownUntil = new Map<string, number>();

/** Never rest longer than 30 minutes before trying again. */
const MAX_COOLDOWN_MS = 30 * 60 * 1000;
/** Rest 1 minute when Google gave no time. */
const DEFAULT_COOLDOWN_MS = 60 * 1000;

/** "a, b, c" -> ["a", "b", "c"] (or [fallback] when empty). */
export function parseModelChain(
  value: string | undefined,
  fallback: string,
): string[] {
  const parsed = (value || "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  return parsed.length > 0 ? parsed : [fallback];
}

/** The models not resting; when all rest, the one that recovers first. */
export function availableModels(chain: string[]): string[] {
  const now = Date.now();
  const usable = chain.filter((name) => (cooldownUntil.get(name) ?? 0) <= now);

  if (usable.length > 0) return usable;

  const soonest = [...chain].sort(
    (a, b) => (cooldownUntil.get(a) ?? 0) - (cooldownUntil.get(b) ?? 0),
  );

  return soonest.slice(0, 1);
}

/** Lets a model rest for seconds (or 1 minute). */
export function markRateLimited(model: string, seconds?: number) {
  const waitMs =
    seconds && Number.isFinite(seconds) && seconds > 0
      ? Math.min(seconds * 1000, MAX_COOLDOWN_MS)
      : DEFAULT_COOLDOWN_MS;

  cooldownUntil.set(model, Date.now() + waitMs);

  console.warn(
    `GEMINI: ${model} is rate limited — skipping it for ${Math.round(waitMs / 1000)}s`,
  );
}

/** The wait time from Google's message ("retry in 48.8s") or the Retry-After header. */
export function parseRetryAfterSeconds(
  body: string,
  header: string | null,
): number | undefined {
  const fromHeader = Number(header);
  if (Number.isFinite(fromHeader) && fromHeader > 0) return fromHeader;

  const match = body.match(/retry in ([\d.]+)s/i);
  if (match) {
    const seconds = Number(match[1]);
    if (Number.isFinite(seconds) && seconds > 0) return seconds;
  }

  return undefined;
}

/** Clears all rests (for tests). */
export function resetCooldowns() {
  cooldownUntil.clear();
}

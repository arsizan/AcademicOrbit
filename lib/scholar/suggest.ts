// Discover's search suggestions while typing (like Google's): "federated lea" -> "federated learning",
// "federated learning for healthcare". The phrases come from titles of real papers (OpenAlex autocomplete).

/** OpenAlex API address. */
const BASE = "https://api.openalex.org";
/** Contact email sent with every request (OPENALEX_MAILTO). */
const MAILTO = process.env.OPENALEX_MAILTO || "";
/** OpenAlex gets at most 2.5 seconds. */
const TIMEOUT_MS = 2500;
/** At most 8 suggestions. */
export const MAX_SUGGESTIONS = 8;

/** Words a suggestion should not end with ("federated learning for"). */
const TRAILING_WORDS = new Set([
  "a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "via",
  "with", "using", "based", "towards", "toward", "is", "are", "vs",
]);

/** Lower case, letters (with Bangla vowel signs) and digits, single spaces. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The continuations of query found in titles, most common first (a title is cut at punctuation). */
export function completionsFromTitles(query: string, titles: string[], max = MAX_SUGGESTIONS): string[] {
  const typed = normalise(query);
  if (typed.length < 2) return [];
  const typedEndsWord = /\s$/.test(query);

  const counts = new Map<string, number>();
  /** Counts one phrase. */
  const add = (phrase: string) => {
    if (phrase === typed || phrase.length > 80) return;
    counts.set(phrase, (counts.get(phrase) || 0) + 1);
  };

  for (const title of titles) {
    const segments = title.split(/[:;,.?!()[\]{}"“”‘’|/]|\s[-–—]\s/);
    for (const segment of segments) {
      const text = normalise(segment);
      let from = text.indexOf(typed);
      while (from > 0 && text[from - 1] !== " ") from = text.indexOf(typed, from + 1);
      if (from < 0) continue;

      const rest = text.slice(from + typed.length);
      const wordEnd = typedEndsWord || rest.startsWith(" ") || rest === "" ? 0 : rest.search(/\s|$/);
      const completedWord = typed + rest.slice(0, wordEnd);
      const following = rest.slice(wordEnd).trim().split(" ").filter(Boolean).slice(0, 4);

      if (!typedEndsWord) add(completedWord);
      let phrase = completedWord;
      for (const word of following) {
        phrase = `${phrase} ${word}`;
        if (!TRAILING_WORDS.has(word)) add(phrase);
      }
      break;
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([phrase]) => phrase);
}

/** One OpenAlex autocomplete result. */
type AutocompleteResult = { display_name?: string | null };

/** OpenAlex autocomplete for works or concepts (an empty list on failure). */
async function autocomplete(entity: "works" | "concepts", query: string): Promise<string[]> {
  const url = new URL(`${BASE}/autocomplete/${entity}`);
  url.searchParams.set("q", query);
  if (MAILTO) url.searchParams.set("mailto", MAILTO);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": "AcademicOrbit/1.0" },
      next: { revalidate: 60 * 60 * 24 },
    });
    if (!response.ok) return [];
    const raw = (await response.json()) as { results?: AutocompleteResult[] };
    return (Array.isArray(raw?.results) ? raw.results : [])
      .map((item) => (typeof item?.display_name === "string" ? item.display_name : ""))
      .filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Answers already worked out on this server (the same few letters come often). */
const cache = new Map<string, string[]>();
/** At most 500 cached answers. */
const CACHE_SIZE = 500;

/** Suggestions for what was typed. Called by app/api/research/suggest/route.ts. */
export async function suggestSearches(query: string): Promise<string[]> {
  const typed = normalise(query);
  if (typed.length < 2) return [];
  const key = `${typed}${/\s$/.test(query) ? " " : ""}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const [titles, concepts] = await Promise.all([
    autocomplete("works", typed),
    typed.split(" ").length <= 2 ? autocomplete("concepts", typed) : Promise.resolve([] as string[]),
  ]);

  const fromTitles = completionsFromTitles(query, titles);
  const fromConcepts = concepts
    .map(normalise)
    .filter((name) => name.startsWith(typed) && name !== typed);

  const merged: string[] = [];
  for (const phrase of [...fromTitles.slice(0, 5), ...fromConcepts, ...fromTitles.slice(5)]) {
    if (!merged.includes(phrase)) merged.push(phrase);
    if (merged.length >= MAX_SUGGESTIONS) break;
  }

  if (merged.length > 0) {
    if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value as string);
    cache.set(key, merged);
  }
  return merged;
}

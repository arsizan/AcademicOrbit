// 2 Dec 2026: where the fake Gemini (fake-gemini.mjs) writes what it was sent,
// and how the tests read it back.
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const GEMINI_LOG = join(tmpdir(), 'academicorbit-e2e-gemini.jsonl');

/** Every call the fake Gemini received whose question contains `marker`. */
export function geminiCalls(marker) {
  let text = '';
  try {
    text = readFileSync(GEMINI_LOG, 'utf8');
  } catch {
    return [];
  }
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter((call) => call && (call.question.includes(marker) || call.user.includes(marker)));
}

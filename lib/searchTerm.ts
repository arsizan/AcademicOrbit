// Makes typed search text safe inside a PostgREST or() filter: , ( ) quotes \ % _ * : ; become spaces
// (they could add new conditions or act as wildcards).

/** Safe search text, at most maxLength characters. Used by the Feed's co-author search. */
export function safeFilterTerm(input: string, maxLength = 60) {
  return input
    .replace(/[,()"'\\%_*:;]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

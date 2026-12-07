// 7 Dec 2026: unit tests for Discover's suggestions and result tabs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalise, completionsFromTitles, MAX_SUGGESTIONS } from "../../lib/scholar/suggest.ts";
import { parseCategory, categoryFilters, paperKindLabel, DISCOVER_CATEGORIES } from "../../lib/scholar/categories.ts";

const TITLES = [
  "Federated Learning for Healthcare: A Survey",
  "Federated learning for healthcare informatics",
  "Federated Learning with Differential Privacy",
  "A study of federated learning in mobile networks",
];

// ─── UT-09 suggestions while typing ─────────────────────────────────────────
test("UT-09a normalise: lower case, punctuation removed, Bangla letters kept", () => {
  assert.equal(normalise("  Federated   Learning!! "), "federated learning");
  assert.equal(normalise("বাংলা ভাষা, গবেষণা"), "বাংলা ভাষা গবেষণা");
});
test("UT-09b 'federated lea' -> the typed word is finished first ('federated learning')", () => {
  assert.equal(completionsFromTitles("federated lea", TITLES)[0], "federated learning");
});
test("UT-09c the most common continuation comes next ('federated learning for healthcare')", () => {
  assert.equal(completionsFromTitles("federated lea", TITLES)[1], "federated learning for healthcare");
});
test("UT-09d no suggestion ends with a joining word or runs into a subtitle", () => {
  const list = completionsFromTitles("federated lea", TITLES);
  assert.equal(list.some((s) => / (for|with|in|of|a)$/.test(s)), false);
  assert.equal(list.some((s) => s.includes("survey")), false);
});
test("UT-09e BVA 1 typed letter -> no suggestions; 2 letters -> suggestions", () => {
  assert.deepEqual(completionsFromTitles("f", TITLES), []);
  assert.ok(completionsFromTitles("fe", TITLES).length > 0);
});
test("UT-09f never more than 8 suggestions", () => {
  const many = Array.from({ length: 50 }, (_, i) => `Deep learning model ${i} for task ${i}`);
  assert.ok(completionsFromTitles("deep", many).length <= MAX_SUGGESTIONS);
});
test("UT-09g the typed text must start a word ('learn' does not match 'unlearning')", () => {
  assert.deepEqual(completionsFromTitles("learn", ["Machine unlearning methods"]), []);
});

// ─── UT-10 result tabs ──────────────────────────────────────────────────────
test("UT-10a tabs in order: All first, then Journal, Conference, Book ... Others last", () => {
  assert.deepEqual(DISCOVER_CATEGORIES.map((c) => c.id), ["all", "journal", "conference", "book", "preprint", "review", "thesis", "dataset", "other"]);
});
test("UT-10b EP a known tab name is kept; an unknown or missing one falls back to All", () => {
  assert.equal(parseCategory("conference"), "conference");
  assert.equal(parseCategory("<script>"), "all");
  assert.equal(parseCategory(null), "all");
});
test("UT-10c each tab sends the right filter", () => {
  assert.deepEqual(categoryFilters("journal"), ["has_abstract:true", "type:article", "primary_location.source.type:journal"]);
  assert.ok(categoryFilters("conference").includes("primary_location.source.type:conference"));
  assert.deepEqual(categoryFilters("book"), ["type:book|book-chapter"]);
  assert.equal(categoryFilters("other").length, 7);
  assert.deepEqual(categoryFilters("all"), ["has_abstract:true"]);
});

// ─── UT-11 the label on each result ─────────────────────────────────────────
test("UT-11a article in a journal -> 'Journal article'; elsewhere -> 'Article'", () => {
  assert.equal(paperKindLabel("article", "journal"), "Journal article");
  assert.equal(paperKindLabel("article", "repository"), "Article");
});
test("UT-11b anything published at a conference -> 'Conference paper'", () => {
  assert.equal(paperKindLabel("article", "conference"), "Conference paper");
});
test("UT-11c other kinds and unknown kinds get readable names", () => {
  assert.equal(paperKindLabel("book-chapter", null), "Book chapter");
  assert.equal(paperKindLabel("dissertation", null), "Thesis");
  assert.equal(paperKindLabel("peer-review", null), "Peer review");
  assert.equal(paperKindLabel(null, null), "Other");
});

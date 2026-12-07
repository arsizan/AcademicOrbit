// 7 Dec 2026: unit tests for the Research Runbook helpers (the novelty feature).
// White-box: basis path testing of paperLinkFrom (V(G) = 4).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  webLink,
  doiFrom,
  paperLinkFrom,
  seedPaperHref,
  isRunbookMissing,
  experimentPostDraft,
  saveExperimentPostDraft,
  readExperimentPostDraft,
  clearExperimentPostDraft,
  outcomeLabel,
  reasonLabel,
  targetTrackLabel,
} from "../../lib/runbook.ts";

// ─── UT-12 links typed into the Runbook ─────────────────────────────────────
test("UT-12a EP http and https links are accepted", () => {
  assert.equal(webLink("https://github.com/team/code"), "https://github.com/team/code");
  assert.equal(webLink(" http://data.example/set.csv "), "http://data.example/set.csv");
});
test("UT-12b EP javascript:, ftp: and text are rejected (no unsafe links)", () => {
  assert.equal(webLink("javascript:alert(1)"), null);
  assert.equal(webLink("ftp://files.example/x"), null);
  assert.equal(webLink("my drive folder"), null);
  assert.equal(webLink(""), null);
});
test("UT-12c BVA link of 1000 characters accepted; 1001 rejected", () => {
  const base = "https://example.com/";
  assert.equal(webLink(base + "a".repeat(1000 - base.length))?.length, 1000);
  assert.equal(webLink(base + "a".repeat(1001 - base.length)), null);
});

// ─── UT-13 DOIs and seed-paper links ────────────────────────────────────────
test("UT-13a EP the same DOI written three ways is read the same", () => {
  assert.equal(doiFrom("10.1000/xyz123"), "10.1000/xyz123");
  assert.equal(doiFrom("doi:10.1000/xyz123"), "10.1000/xyz123");
  assert.equal(doiFrom("https://doi.org/10.1000/xyz123"), "10.1000/xyz123");
  assert.equal(doiFrom("https://dx.doi.org/10.1000/xyz123"), "10.1000/xyz123");
});
test("UT-13b BVA registrant code of 3 digits rejected, 4 accepted, 9 accepted, 10 rejected", () => {
  assert.equal(doiFrom("10.123/x"), null);
  assert.equal(doiFrom("10.1234/x"), "10.1234/x");
  assert.equal(doiFrom("10.123456789/x"), "10.123456789/x");
  assert.equal(doiFrom("10.1234567890/x"), null);
});
test("UT-13c BVA DOI of 200 characters accepted; 201 rejected", () => {
  assert.equal(doiFrom("10.1000/" + "a".repeat(192))?.length, 200);
  assert.equal(doiFrom("10.1000/" + "a".repeat(193)), null);
});
// White-box (basis path): paperLinkFrom has 3 decisions -> V(G) = 4 paths.
test("UT-13d path 1: nothing typed -> no DOI, no link", () => {
  assert.deepEqual(paperLinkFrom("   "), { doi: null, url: null });
});
test("UT-13e path 2: a DOI -> kept as DOI with its doi.org link", () => {
  assert.deepEqual(paperLinkFrom("doi:10.1000/abc"), { doi: "10.1000/abc", url: "https://doi.org/10.1000/abc" });
});
test("UT-13f path 3: a web link -> kept as link", () => {
  assert.deepEqual(paperLinkFrom("https://arxiv.org/abs/1234.5678"), { doi: null, url: "https://arxiv.org/abs/1234.5678" });
});
test("UT-13g path 4: neither -> 'invalid' (the form shows an error)", () => {
  assert.equal(paperLinkFrom("see the paper in my email"), "invalid");
});
test("UT-13h a seed paper opens its link, else its DOI, else nothing", () => {
  assert.equal(seedPaperHref({ url: "https://arxiv.org/abs/1", doi: "10.1000/x" }), "https://arxiv.org/abs/1");
  assert.equal(seedPaperHref({ url: "javascript:alert(1)", doi: "10.1000/x" }), "https://doi.org/10.1000/x");
  assert.equal(seedPaperHref({ url: null, doi: null }), null);
});

// ─── UT-14 "Share as post": the draft made from an experiment ───────────────
const experiment = (over = {}) => ({
  id: "e1",
  workspace_id: "w1",
  author_id: "u1",
  title: "CNN on 2,000 leaf images",
  method: "ResNet-18, transfer learning",
  dataset: "PlantVillage subset",
  setup: "lr 0.001, 20 epochs",
  result: "61% accuracy",
  outcome: "failed",
  reason: "Too few images per class; next: augmentation",
  link: "https://github.com/team/leaf",
  shared_post_id: null,
  created_at: null,
  updated_at: null,
  ...over,
});
test("UT-14a EP failed experiment -> Negative Results post, 'What did not work: ...'", () => {
  const draft = experimentPostDraft(experiment(), "u1", "deep learning");
  assert.equal(draft.postType, "negative_results");
  assert.equal(draft.title, "What did not work: CNN on 2,000 leaf images");
});
test("UT-14b EP partly worked -> Negative Results; worked -> Research Note", () => {
  assert.equal(experimentPostDraft(experiment({ outcome: "partial" }), "u1", null).postType, "negative_results");
  assert.equal(experimentPostDraft(experiment({ outcome: "partial" }), "u1", null).title.startsWith("What partly worked: "), true);
  assert.equal(experimentPostDraft(experiment({ outcome: "worked" }), "u1", null).postType, "research_note");
});
test("UT-14c the draft lists method, data, setup, result, reason and link, one per line", () => {
  const lines = experimentPostDraft(experiment(), "u1", null).content.split("\n");
  assert.deepEqual(lines.map((line) => line.split(":")[0]), ["Method", "Data", "Setup", "Result", "Why it did not work, and what we changed", "Code or data"]);
});
test("UT-14d an entry with only a title still makes a post ('What we tried: ...')", () => {
  const bare = experiment({ method: null, dataset: null, setup: null, result: null, reason: null, link: null });
  assert.equal(experimentPostDraft(bare, "u1", null).content, "What we tried: CNN on 2,000 leaf images");
});
test("UT-14e an unsafe link is left out of the post", () => {
  const draft = experimentPostDraft(experiment({ link: "javascript:alert(1)" }), "u1", null);
  assert.equal(draft.content.includes("javascript"), false);
});
test("UT-14f BVA a 250-character title is cut to 200; topics become keywords", () => {
  const draft = experimentPostDraft(experiment({ title: "t".repeat(250) }), "u1", "  plant disease, CNN  ");
  assert.equal(draft.title.length, 200);
  assert.equal(draft.keywords, "plant disease, CNN");
});

// ─── UT-15 the draft is kept only for the member who made it ────────────────
function withStorage(fail = false) {
  const store = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => {
        if (fail) throw new Error("storage is off");
        store.set(key, value);
      },
      removeItem: (key) => void store.delete(key),
    },
  };
  return store;
}
test("UT-15a saved draft is read back by the same member", () => {
  withStorage();
  const draft = experimentPostDraft(experiment(), "u1", null);
  assert.equal(saveExperimentPostDraft(draft), true);
  assert.deepEqual(readExperimentPostDraft("u1"), draft);
});
test("UT-15b another member on the same browser gets nothing (privacy)", () => {
  withStorage();
  saveExperimentPostDraft(experimentPostDraft(experiment(), "u1", null));
  assert.equal(readExperimentPostDraft("u2"), null);
});
test("UT-15c a tampered draft is ignored; after clearing there is no draft", () => {
  const store = withStorage();
  store.set("academicorbit.runbook.postDraft", '{"userId":"u1","postType":"admin_post"}');
  assert.equal(readExperimentPostDraft("u1"), null);
  saveExperimentPostDraft(experimentPostDraft(experiment(), "u1", null));
  clearExperimentPostDraft();
  assert.equal(readExperimentPostDraft("u1"), null);
});
test("UT-15d storage switched off -> save reports false, nothing breaks", () => {
  withStorage(true);
  assert.equal(saveExperimentPostDraft(experimentPostDraft(experiment(), "u1", null)), false);
});

// ─── UT-16 messages and labels ──────────────────────────────────────────────
test("UT-16a database not updated yet -> clear message instead of an empty Runbook", () => {
  assert.equal(isRunbookMissing({ code: "42P01" }), true);
  assert.equal(isRunbookMissing({ code: "PGRST205" }), true);
  assert.equal(isRunbookMissing({ message: "Could not find the function public.update_workspace_brief" }), true);
  assert.equal(isRunbookMissing({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isRunbookMissing(null), false);
});
test("UT-16b labels: outcome, reason heading and target", () => {
  assert.equal(outcomeLabel("partial"), "Partly worked");
  assert.equal(outcomeLabel("unknown"), "Not set");
  assert.equal(reasonLabel("worked"), "Notes");
  assert.equal(reasonLabel("failed"), "Why it failed, and what changed next");
  assert.equal(targetTrackLabel("journal"), "Journal article");
  assert.equal(targetTrackLabel("x"), null);
});

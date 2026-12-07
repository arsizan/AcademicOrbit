// 7 Dec 2026: unit tests for the small security helpers.
// Black-box: equivalence partitioning (EP) and boundary value analysis (BVA).
// White-box: basis path testing of sameSitePath (V(G) = 6).
// Run: node --test --test-reporter=spec "testing/unit/*.test.mjs"  (Node.js 22.18 or newer)
import { test } from "node:test";
import assert from "node:assert/strict";
import { passwordProblem } from "../../lib/passwordPolicy.ts";
import { sameSitePath } from "../../lib/safePath.ts";
import { safeFilterTerm } from "../../lib/searchTerm.ts";
import { uploadProblem, chatUploadProblem, asUploadBody, MAX_IMAGE_BYTES, MAX_FILE_BYTES, MAX_CHAT_FILE_BYTES } from "../../lib/uploadRules.ts";
import { checkRateLimit } from "../../lib/serverAuth.ts";

// ─── UT-01 passwordProblem (sign-up / reset password rule) ─────────────────
test("UT-01a BVA length 7 (Abcdef1) -> rejected", () => {
  assert.equal(passwordProblem("Abcdef1"), "Password must be at least 8 characters.");
});
test("UT-01b BVA length 8 (Abcdef12) -> accepted", () => {
  assert.equal(passwordProblem("Abcdef12"), "");
});
test("UT-01c BVA length 9 (Abcdef123) -> accepted", () => {
  assert.equal(passwordProblem("Abcdef123"), "");
});
test("UT-01d EP empty password -> rejected", () => {
  assert.equal(passwordProblem(""), "Password must be at least 8 characters.");
});
test("UT-01e EP no uppercase -> rejected", () => {
  assert.equal(passwordProblem("abcdefg1"), "Add at least one uppercase letter.");
});
test("UT-01f EP no lowercase -> rejected", () => {
  assert.equal(passwordProblem("ABCDEFG1"), "Add at least one lowercase letter.");
});
test("UT-01g EP no number -> rejected", () => {
  assert.equal(passwordProblem("Abcdefgh"), "Add at least one number.");
});

// ─── UT-02 sameSitePath (no redirect to another website) ───────────────────
// White-box: 5 predicates (3 in the first if, 2 in the second) -> V(G) = 6.
test("UT-02a path 1: empty value -> null", () => {
  assert.equal(sameSitePath(null), null);
  assert.equal(sameSitePath(undefined), null);
  assert.equal(sameSitePath(""), null);
});
test("UT-02b path 2: no leading slash (feed) -> null", () => {
  assert.equal(sameSitePath("feed"), null);
  assert.equal(sameSitePath("https://evil.example/feed"), null);
});
test("UT-02c path 3: leaves the site (//evil.example, /<tab>/evil.example, /\\evil.example) -> null", () => {
  assert.equal(sameSitePath("//evil.example"), null);
  assert.equal(sameSitePath("/\t/evil.example"), null);
  assert.equal(sameSitePath("/\\evil.example"), null);
});
test("UT-02d path 4: /.//evil.example normalises to //evil.example -> null", () => {
  assert.equal(sameSitePath("/.//evil.example"), null);
});
test("UT-02e path 5: on-site address keeps path, query and #part", () => {
  assert.equal(sameSitePath("/feed"), "/feed");
  assert.equal(sameSitePath("/messages?c=12#last"), "/messages?c=12#last");
});
test("UT-02f path 6 (second check fails without //) is infeasible: 200,000 random inputs never reach it", () => {
  const BASE = "https://academicorbit.invalid";
  const alphabet = ["/", "\\", ".", "\t", "\n", ":", "@", "?", "#", "%", "e", "x", "2", "f"];
  // A fixed-seed generator (mulberry32), so every run tries the same inputs.
  let seed = 12345;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let reached = 0;
  for (let i = 0; i < 200000; i++) {
    let value = "/";
    const length = 1 + Math.floor(random() * 12);
    for (let j = 0; j < length; j++) value += alphabet[Math.floor(random() * alphabet.length)];
    let first;
    try {
      first = new URL(value, BASE);
    } catch {
      continue;
    }
    if (first.origin !== BASE) continue;
    const path = `${first.pathname}${first.search}${first.hash}`;
    if (path.startsWith("//")) continue;
    let leaves = false;
    try {
      leaves = new URL(path, BASE).origin !== BASE;
    } catch {
      leaves = true;
    }
    if (leaves) reached++;
    // Whatever the path, the function must never return an address that leaves the site.
    const result = sameSitePath(value);
    if (result !== null) assert.equal(new URL(result, BASE).origin, BASE);
  }
  assert.equal(reached, 0);
});

// ─── UT-03 safeFilterTerm (search text that cannot change the query) ───────
test("UT-03a BVA 59 characters -> kept (59)", () => {
  assert.equal(safeFilterTerm("a".repeat(59)).length, 59);
});
test("UT-03b BVA 60 characters -> kept (60)", () => {
  assert.equal(safeFilterTerm("a".repeat(60)).length, 60);
});
test("UT-03c BVA 61 characters -> cut to 60", () => {
  assert.equal(safeFilterTerm("a".repeat(61)).length, 60);
});
test("UT-03d EP query-breaking characters , ( ) \" ' \\ % _ * : ; become spaces", () => {
  assert.equal(safeFilterTerm(`rahman,email.ilike.%x%)`), "rahman email.ilike. x");
  assert.equal(safeFilterTerm(`a"b'c\\d_e*f:g;h`), "a b c d e f g h");
});
test("UT-03e EP name, email and department characters stay", () => {
  assert.equal(safeFilterTerm("  Md. Abdur-Rahman  "), "Md. Abdur-Rahman");
  assert.equal(safeFilterTerm("name@example.com"), "name@example.com");
});
test("UT-03f no trailing space after the 60-character cut", () => {
  assert.equal(safeFilterTerm(`${"a".repeat(59)} b`).endsWith(" "), false);
});

// ─── UT-04 upload rules (file size and type limits) ─────────────────────────
// Only name, size and type are read, so a plain object stands in for a large File.
const fakeFile = (size, type, name = "file") => ({ name, size, type });
test("UT-04a BVA image exactly 5 MB -> allowed", () => {
  assert.equal(uploadProblem(fakeFile(MAX_IMAGE_BYTES, "image/png"), { imagesOnly: true }), "");
});
test("UT-04b BVA image 5 MB + 1 byte -> rejected", () => {
  assert.match(uploadProblem(fakeFile(MAX_IMAGE_BYTES + 1, "image/png"), { imagesOnly: true }), /larger than 5 MB/);
});
test("UT-04c BVA empty file (0 bytes) -> rejected; 1 byte -> allowed", () => {
  assert.match(uploadProblem(fakeFile(0, "application/pdf")), /is empty/);
  assert.equal(uploadProblem(fakeFile(1, "application/pdf")), "");
});
test("UT-04d BVA post file 50 MB -> allowed; 50 MB + 1 byte -> rejected", () => {
  assert.equal(uploadProblem(fakeFile(MAX_FILE_BYTES, "application/pdf")), "");
  assert.match(uploadProblem(fakeFile(MAX_FILE_BYTES + 1, "application/pdf")), /larger than 50 MB/);
});
test("UT-04e BVA chat file 25 MB -> allowed; 25 MB + 1 byte -> rejected", () => {
  assert.equal(chatUploadProblem(fakeFile(MAX_CHAT_FILE_BYTES, "application/zip")), "");
  assert.match(chatUploadProblem(fakeFile(MAX_CHAT_FILE_BYTES + 1, "application/zip")), /larger than 25 MB/);
});
test("UT-04f EP a PDF as a profile picture -> rejected", () => {
  assert.match(uploadProblem(fakeFile(1000, "application/pdf"), { imagesOnly: true }), /not a PNG, JPG, GIF or WebP/);
});
test("UT-04g EP an HTML file is stored as a download (cannot run in the browser)", () => {
  const stored = asUploadBody(new File(["<script>x</script>"], "page.html", { type: "text/html" }));
  assert.equal(stored.type, "application/octet-stream");
});
test("UT-04h EP a PDF keeps its type; chat audio alias audio/x-m4a becomes audio/mp4", () => {
  assert.equal(asUploadBody(new File(["%PDF"], "paper.pdf", { type: "application/pdf" })).type, "application/pdf");
  assert.equal(asUploadBody(new File(["x"], "voice.m4a", { type: "audio/x-m4a" }), { allowAudio: true }).type, "audio/mp4");
  assert.equal(asUploadBody(new File(["x"], "voice.m4a", { type: "audio/x-m4a" })).type, "application/octet-stream");
});

// ─── UT-05 rate limits (API abuse protection) ───────────────────────────────
test("UT-05a BVA search: 20th request allowed, 21st blocked", () => {
  const user = "ut05a-user";
  for (let i = 1; i <= 20; i++) assert.equal(checkRateLimit(user, "search").allowed, true, `request ${i}`);
  const blocked = checkRateLimit(user, "search");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.resetsInSeconds > 0 && blocked.resetsInSeconds <= 3600);
});
test("UT-05b BVA AI assistant: 15th question allowed, 16th blocked", () => {
  const user = "ut05b-user";
  for (let i = 1; i <= 15; i++) assert.equal(checkRateLimit(user, "assistant").allowed, true, `question ${i}`);
  assert.equal(checkRateLimit(user, "assistant").allowed, false);
});
test("UT-05c EP one member's limit does not block another member", () => {
  for (let i = 0; i < 21; i++) checkRateLimit("ut05c-a", "search");
  assert.equal(checkRateLimit("ut05c-a", "search").allowed, false);
  assert.equal(checkRateLimit("ut05c-b", "search").allowed, true);
});

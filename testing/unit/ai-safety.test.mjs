// 7 Dec 2026: unit tests for the AI assistant's leak protection.
// Key-shaped values are never written out: they come from fake-secrets.mjs,
// which builds them from parts at run time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FAKE_GOOGLE_KEY, FAKE_TOKEN, FAKE_EMAIL, FAKE_PHONE } from "../../tests/e2e/fake-secrets.mjs";
import { redactSecrets, containsSecret, readHistory, isFollowUp } from "../../lib/ai/safety.ts";

const join = (...parts) => parts.join("");

// ─── UT-06 redactSecrets: what the assistant writes is cleaned first ──────
test("UT-06a a Google-style API key in an answer -> [hidden]", () => {
  assert.equal(redactSecrets(`key: ${FAKE_GOOGLE_KEY}`), "key: [hidden]");
});
test("UT-06b a JSON Web Token (Supabase key or session) -> [hidden]", () => {
  assert.equal(redactSecrets(`token ${FAKE_TOKEN} end`), "token [hidden] end");
});
test("UT-06c a member's email address and a Bangladeshi phone number -> [hidden]", () => {
  assert.equal(redactSecrets(`mail ${FAKE_EMAIL} or call ${FAKE_PHONE}`), "mail [hidden] or call [hidden]");
});
test("UT-06d the database address (project.supabase.co) and 'service role' -> [hidden]", () => {
  const host = join("abcdefghij", "klmnopqrst", ".supa", "base.co");
  assert.equal(redactSecrets(`server ${host} uses the service role key`), "server [hidden] uses the [hidden]");
});
test("UT-06e the public contact address stays visible", () => {
  process.env.NEXT_PUBLIC_CONTACT_EMAIL = join("contact", "@", "academicorbit.com");
  assert.equal(redactSecrets(`Write to ${join("contact", "@", "academicorbit.com")}`), `Write to ${join("contact", "@", "academicorbit.com")}`);
  delete process.env.NEXT_PUBLIC_CONTACT_EMAIL;
});
test("UT-06f normal help text is not changed", () => {
  const text = "Open Workspace, choose your team and press Runbook.";
  assert.equal(redactSecrets(text), text);
});

// ─── UT-07 containsSecret: such questions are never sent to the AI ────────
test("UT-07a a question with a written-out password -> blocked", () => {
  assert.equal(containsSecret("my password is Abc12345 why can't I log in"), true);
  assert.equal(containsSecret("amar password holo Abc12345, login hocche na"), true);
});
test("UT-07b a question with a key or token -> blocked", () => {
  assert.equal(containsSecret(`is this key ok ${FAKE_GOOGLE_KEY}`), true);
  assert.equal(containsSecret(`my token ${FAKE_TOKEN}`), true);
});
test("UT-07c an ordinary question about passwords -> allowed", () => {
  assert.equal(containsSecret("How do I reset my password?"), false);
  assert.equal(containsSecret("password reset kivabe korbo?"), false);
});

// ─── UT-08 readHistory / isFollowUp: only expected chat history is used ──
test("UT-08a anything that is not a list -> no history", () => {
  assert.deepEqual(readHistory("drop table"), []);
  assert.deepEqual(readHistory({ question: "a", answer: "b" }), []);
});
test("UT-08b BVA 5 turns sent -> only the last 3 kept", () => {
  const turns = [1, 2, 3, 4, 5].map((n) => ({ question: `q${n}`, answer: `a${n}` }));
  assert.deepEqual(readHistory(turns).map((t) => t.question), ["q3", "q4", "q5"]);
});
test("UT-08c BVA question of 300 characters kept; 301 cut to 300", () => {
  assert.equal(readHistory([{ question: "x".repeat(300), answer: "a" }])[0].question.length, 300);
  const cut = readHistory([{ question: "x".repeat(301), answer: "a" }])[0].question;
  assert.equal(cut.length, 300);
  assert.ok(cut.endsWith("…"));
});
test("UT-08d EP wrong shapes are dropped; secrets inside history are hidden", () => {
  const history = readHistory([{ question: 1, answer: "a" }, null, { question: `key ${FAKE_GOOGLE_KEY}`, answer: "ok" }]);
  assert.deepEqual(history, [{ question: "key [hidden]", answer: "ok" }]);
});
test("UT-08e follow-up questions are recognised (English and Banglish)", () => {
  assert.equal(isFollowUp("how?"), true);
  assert.equal(isFollowUp("how do I delete it from my profile"), true);
  assert.equal(isFollowUp("eta kivabe delete korbo profile theke"), true);
  assert.equal(isFollowUp("How do I create a workspace for my thesis team"), false);
});

// 7 Dec 2026: unit tests for the profile completeness measure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { profileCompletion } from "../../lib/profileCompletion.ts";

const base = {
  full_name: "Test Member",
  department: "CSE",
  academic_level: "Undergraduate",
  skills: "Python",
  interests: "Machine learning",
  bio: "Final-year student",
  research_area: "AI",
  expertise: "Data analysis",
  profile_pic_url: "https://example.com/p.png",
};

// ─── UT-17 profileCompletion ────────────────────────────────────────────────
test("UT-17a EP no profile -> 0% and 10 items missing", () => {
  const result = profileCompletion(null);
  assert.equal(result.score, 0);
  assert.equal(result.missing.length, 10);
});
test("UT-17b student with every field (12 of 12) -> 100%", () => {
  assert.equal(profileCompletion({ ...base, user_role: "student", batch: "2022", session: "2021-22" }).score, 100);
});
test("UT-17c student without batch and session (10 of 12) -> 83%, both named as missing", () => {
  const result = profileCompletion({ ...base, user_role: "student" });
  assert.equal(result.score, 83);
  assert.deepEqual(result.missing, ["Batch", "Session"]);
});
test("UT-17d alumni are also asked for graduation year, position and institution (10 of 13 -> 77%)", () => {
  assert.equal(profileCompletion({ ...base, user_role: "alumni" }).score, 77);
  assert.equal(profileCompletion({ ...base, user_role: "alumni", graduation_year: 2024, current_position: "Engineer", company_or_institution: "PUST" }).score, 100);
});
test("UT-17e EP a field with only spaces counts as empty", () => {
  const result = profileCompletion({ ...base, user_role: "faculty", bio: "   ", company_or_institution: "PUST" });
  assert.equal(result.score, 91);
  assert.deepEqual(result.missing, ["Bio"]);
});

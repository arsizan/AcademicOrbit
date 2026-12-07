# AcademicOrbit — testing report

<!-- 7 Dec 2026: testing folder (test code + raw results) -->

Test code, raw results and third-party screenshots for **AcademicOrbit** (www.academicorbit.com).
Every run below was made on **7 December 2026** on the latest code (Research Runbook and Discover
updates included), except the load test, which comes from the October testing round.

## Summary

| Level / type | What it checks | Tool / platform | Result |
|---|---|---|---|
| Unit testing | Each function on its own | Node.js test runner | **85 cases: 84 pass, 1 minor fail** |
| Black-box (BVA + EP) | Values at, below and above every limit; valid and invalid inputs | Inside the unit and browser tests | Pass (except the 1 above) |
| White-box (basis path + coverage) | Every independent path; code coverage | Node.js coverage | All feasible paths pass · 90% of lines |
| Integration | App logic + database security rules together | PGlite (the PostgreSQL engine) | **629 / 629 pass** (+ 20 / 20 backup-script checks) |
| System | The whole app in a real browser | Playwright + Chromium | **133 / 133 pass** |
| Performance / load (Oct) | 50 users non-stop for 3 minutes | autocannon | 78,787 requests, 0 errors, 99% under 0.18 s |
| Third-party audits | Speed, SEO, HTTPS, security headers | PageSpeed Insights · SSL Labs · HTTP Observatory | 100 ×4 · A+ · B+ |
| Regression | Everything again after each change | Full test suite (GitHub Actions runs it on every push) | Pass (7 Dec run) |
| Acceptance (UAT) | Real users try real tasks | Task sheet + SUS survey | Planned (next step) |

BVA = boundary value analysis (at, just below and just above each limit).
EP = equivalence partitioning (one case for each class of valid and invalid input).

## What is in this folder

| Path | Contents |
|---|---|
| `unit/` | The 85 unit test cases (5 files, `UT-01` … `UT-17`) |
| `results/2026-12-07/unit-tests.txt` | Raw output of the unit tests (every case, pass/fail) |
| `results/2026-12-07/unit-tests-junit.xml` | The same in JUnit XML |
| `results/2026-12-07/unit-coverage.txt` | Code coverage of the tested modules |
| `results/2026-12-07/database-tests.txt` | Raw output of the 8 database (integration) test files |
| `results/2026-12-07/storage-script-test.txt` | Raw output of the storage backup script test |
| `results/2026-12-07/browser-tests.txt` | Raw output of the 133 browser (system) tests |
| `results/2026-12-07/browser-tests-junit.xml` | The same in JUnit XML |
| `results/2026-12-07/third-party/` | Screenshots of the live PageSpeed, SSL Labs and Observatory results |

The database tests live in `tests/db/`, the browser tests in `tests/e2e/` and the backup script test
in `tests/scripts/`. Values shaped like keys or tokens are never written in any file: the tests build
fake ones from parts at run time (`tests/e2e/fake-secrets.mjs`).

## How to run (from the repository root)

| Tests | Command | Needs |
|---|---|---|
| Unit | `node --test --test-reporter=spec "testing/unit/*.test.mjs"` | Node.js 22.18 or newer |
| Unit + coverage | `node --test --experimental-test-coverage --test-coverage-include="lib/**" "testing/unit/*.test.mjs"` | Node.js 22.18 or newer |
| Integration (database) | `npm run test:db` | `npm install` once |
| Backup script | `npm run test:scripts` | `npm install` once |
| System (browser) | `npm run test:e2e` | `npx playwright install chromium` once |

The unit tests import the TypeScript files in `lib/` directly, using Node.js's built-in type
stripping, so no extra package is needed. Node.js may print a `MODULE_TYPELESS_PACKAGE_JSON`
warning; it is harmless (add `--disable-warning=MODULE_TYPELESS_PACKAGE_JSON` to hide it).

## 1. Unit testing (black-box techniques)

| Group | Function | Technique | Cases | Result |
|---|---|---|---|---|
| UT-01 | `passwordProblem` — sign-up password rule | BVA (7/8/9 characters), EP | 7 | Pass |
| UT-02 | `sameSitePath` — after-login redirect stays on the site | Basis path, EP | 6 | Pass |
| UT-03 | `safeFilterTerm` — search text cannot change the query | BVA (59/60/61), EP | 6 | **5 pass, 1 fail** |
| UT-04 | Upload rules — size and type limits | BVA (5 MB, 50 MB, 25 MB, 0/1 byte), EP | 8 | Pass |
| UT-05 | `checkRateLimit` — abuse protection | BVA (20/21 searches, 15/16 AI questions), EP | 3 | Pass |
| UT-06 | `redactSecrets` — AI answers never show keys, emails, phones | EP | 6 | Pass |
| UT-07 | `containsSecret` — questions with passwords or keys are not sent | EP | 3 | Pass |
| UT-08 | `readHistory`, `isFollowUp` — only expected chat history is used | BVA (3 turns, 300/301 characters), EP | 5 | Pass |
| UT-09 | Discover suggestions while typing | BVA (1/2 letters, 8 suggestions), EP | 7 | Pass |
| UT-10 | Discover result tabs | EP | 3 | Pass |
| UT-11 | Label on each Discover result | EP | 3 | Pass |
| UT-12 | Runbook links (`webLink`) | BVA (1000/1001 characters), EP | 3 | Pass |
| UT-13 | DOIs and seed-paper links (`doiFrom`, `paperLinkFrom`) | Basis path, BVA (4–9 digits, 200/201), EP | 8 | Pass |
| UT-14 | "Share as post" draft from an experiment | BVA (200-character title), EP | 6 | Pass |
| UT-15 | The draft is kept only for its author | EP | 4 | Pass |
| UT-16 | Runbook messages and labels | EP | 2 | Pass |
| UT-17 | `profileCompletion` — profile completeness | EP | 5 | Pass |
| | | | **85** | **84 pass, 1 fail** |

Sample cases (the full list with every result is in `results/2026-12-07/unit-tests.txt`):

| ID | Type | Input | Expected | Actual | Result |
|---|---|---|---|---|---|
| UT-01a | BVA | Password `Abcdef1` (7 characters) | Rejected | Rejected | Pass |
| UT-01b | BVA | Password `Abcdef12` (8 characters) | Accepted | Accepted | Pass |
| UT-04b | BVA | Profile photo of 5 MB + 1 byte | Rejected | Rejected | Pass |
| UT-05a | BVA | 21st paper search in one hour | Blocked | Blocked | Pass |
| UT-02c | EP | Redirect to `//evil.example` after login | Refused | Refused | Pass |
| UT-06a | EP | AI answer that contains an API key | Shown as `[hidden]` | `[hidden]` | Pass |
| UT-14a | EP | Failed experiment → Share as post | Negative Results draft | Negative Results draft | Pass |
| UT-15b | EP | Another member opens that draft | Nothing | Nothing | Pass |
| UT-03f | BVA | Search text: 59 letters + `" b"` | No space at the end | Ends with a space | **Fail** |

**The one fail (UT-03f)** is a known low-severity issue from the October testing round:
`safeFilterTerm` trims the text before cutting it to 60 characters, so a cut can leave a space at
the end. Search still works and nothing unsafe gets through; the fix is one line.

## 2. White-box testing

**Basis path — `paperLinkFrom()`** (reads a paper's DOI or link in the Runbook).
Flow graph nodes: 1 start (trim the text) · 2 empty? · 3 return nothing · 4 DOI? · 5 return DOI +
doi.org link · 6 web link? · 7 return the link · 8 return "invalid" · 9 end.

- Cyclomatic complexity: V(G) = decisions + 1 = 3 + 1 = **4**; V(G) = E − N + 2 = 11 − 9 + 2 = **4**.

| Path | Route | Input | Test | Result |
|---|---|---|---|---|
| P1 | 1-2-3-9 | nothing typed | UT-13d | Pass |
| P2 | 1-2-4-5-9 | `doi:10.1000/abc` | UT-13e | Pass |
| P3 | 1-2-4-6-7-9 | `https://arxiv.org/abs/1234.5678` | UT-13f | Pass |
| P4 | 1-2-4-6-8-9 | any other text | UT-13g | Pass |

**Basis path — `sameSitePath()`** (keeps the after-login redirect on our own site): 5 conditions,
V(G) = **6**. Paths 1–5 are tested (UT-02a … UT-02e) and pass. Path 6 (the second check fails without
a leading `//`) is impossible: 200,000 random inputs never reached it (UT-02f).

**Coverage** of the tested modules (`results/2026-12-07/unit-coverage.txt`):
**90.32% of lines, 89.79% of branches, 89.47% of functions.** The uncovered lines are mostly
network calls (OpenAlex, the Supabase sign-in check), which the browser tests exercise.

## 3. Integration testing — database (629 / 629 pass)

The 8 files in `tests/db/` run the project's migrations on PGlite (the PostgreSQL engine) and check
that functions, triggers and security rules work together: who can read or change what.

| File | What it checks | Checks | Result |
|---|---|---|---|
| `phase4.test.mjs` | Posts, files, chats, requests, moderation, ORCID, data export and account deletion | 214 | Pass |
| `phase5.test.mjs` | Security rules, indexes, search, consent, error log | 150 | Pass |
| `phase3.test.mjs` | Search, researcher directory and collaborator suggestions on the server | 77 | Pass |
| `runbook.test.mjs` | Research Runbook: brief, seed papers, experiments, export, deletion | 64 | Pass |
| `public-pages.test.mjs` | Public posts and profiles for search engines; private data stays private | 43 | Pass |
| `rename.test.mjs` | Rename to AcademicOrbit over existing data | 31 | Pass |
| `phase4-legacy.test.mjs` | Older rows still work after the updates | 29 | Pass |
| `message-actions.test.mjs` | Message edit, pin and delete rules | 21 | Pass |
| | | **629** | **All pass** |

Plus `tests/scripts/backupStorage.test.mjs`: 20 / 20 checks pass.

## 4. System testing — browser (133 / 133 pass)

The 19 files in `tests/e2e/` drive Chromium (Playwright 1.65) through a production build of the app,
with a test copy of the backend. Run time: 5.0 minutes.

| File | Tests | File | Tests |
|---|---|---|---|
| `redesign.spec.mjs` | 19 | `public-pages.spec.mjs` | 7 |
| `phase5.spec.mjs` | 19 | `previews.spec.mjs` | 6 |
| `a11y.spec.mjs` (accessibility, axe) | 11 | `profile.spec.mjs` | 6 |
| `auth.spec.mjs` | 10 | `offline.spec.mjs` | 4 |
| `messages.spec.mjs` | 10 | `runbook.spec.mjs` | 4 |
| `assistant.spec.mjs` | 9 | `admin.spec.mjs` | 3 |
| `layout.spec.mjs` | 7 | `discover.spec.mjs` | 3 |
| `message-actions.spec.mjs` | 7 | `workspace.spec.mjs` | 3 |
| `fonts.spec.mjs` | 2 | `feed.spec.mjs` | 2 |
| `requests.spec.mjs` | 1 | **Total** | **133 — all pass** |

## 5. Third-party audits of the live site (7 Dec 2026, 11:12–11:14 PM Bangladesh time)

| Tool | Result | Screenshot | Live report |
|---|---|---|---|
| Google PageSpeed Insights (Lighthouse 13.6), phone on slow 4G | Performance 100 · Accessibility 100 · Best Practices 100 · SEO 100; first content 0.9 s, main content 0.9 s, blocking time 90 ms, layout shift 0, speed index 1.8 s | `1-pagespeed-mobile-scores.png`, `2-pagespeed-mobile-metrics.png` | [open](https://pagespeed.web.dev/analysis/https-www-academicorbit-com/t0n1lllmgdnra3kdx4x4kn?form_factor=mobile) |
| Google PageSpeed Insights, desktop | 100 · 100 · 100 · 100 | `3-pagespeed-desktop-scores.png` | [open](https://pagespeed.web.dev/analysis/https-www-academicorbit-com/t0n1lllmgdnra3kdx4x4kn?form_factor=desktop) |
| Qualys SSL Labs | A+ (server 1) and A (server 2); TLS 1.3, post-quantum key exchange | `4-ssl-labs-A-plus.png`, `5-ssl-labs-both-servers.png` | [open](https://www.ssllabs.com/ssltest/analyze.html?d=www.academicorbit.com&hideResults=on) |
| Mozilla HTTP Observatory | B+ (80/100), 11 of 12 tests pass; the one miss is the inline-script rule of the Content-Security-Policy | `6-mozilla-observatory-B-plus.png` | [open](https://developer.mozilla.org/en-US/observatory/analyze?host=www.academicorbit.com) |

![PageSpeed, phone](results/2026-12-07/third-party/1-pagespeed-mobile-scores.png)
![PageSpeed, phone metrics](results/2026-12-07/third-party/2-pagespeed-mobile-metrics.png)
![PageSpeed, desktop](results/2026-12-07/third-party/3-pagespeed-desktop-scores.png)
![SSL Labs A+](results/2026-12-07/third-party/4-ssl-labs-A-plus.png)
![SSL Labs, both servers](results/2026-12-07/third-party/5-ssl-labs-both-servers.png)
![Mozilla HTTP Observatory B+](results/2026-12-07/third-party/6-mozilla-observatory-B-plus.png)

## 6. Load and accessibility (October testing round)

- Load (autocannon, local production build): 50 users non-stop for 3 minutes → 78,787 requests,
  0 errors, 99% answered in under 178 ms; memory stayed flat.
- Accessibility (axe, WCAG 2.1 AA): 0 violations on 12 pages.
- Realtime: a new chat message appeared on the other screen in 72 ms.
- Raw notes of that round: `testing-assignment-notes.md` in the repository root.

## 7. Issues found by testing

| Issue | Severity | Status |
|---|---|---|
| Message box hidden behind the menu on phones | High | Fixed |
| Pages looked empty when the server could not be reached | Medium | Fixed |
| Bangla search with several words finds too little | Medium | Planned (Bangla phase) |
| Security headers still allow inline scripts (Observatory B+) | Low | Planned |
| Search text cut at 60 characters can end with a space (UT-03f) | Low | Open — one-line fix |

## 8. Acceptance testing (planned)

10–15 PUST students and alumni will: sign up and complete the profile, make a research post, send a
collaboration request, create a workspace and log an experiment, and share it as a Negative Results
post. Then they fill in the SUS questionnaire (68 or more = above-average usability) and three
questions about the features.

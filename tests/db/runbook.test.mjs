// 7 Dec 2026: the Research Runbook (20261207000000_research_runbook.sql): the
// research brief, seed papers and the experiment log, checked as the owner, a
// member, an outsider and a signed-out visitor; the data download; account and
// workspace deletion; running the file twice.
import assert from 'node:assert/strict';
import { makeDb, applyMigration, asUser, uid } from './harness.mjs';

let passed = 0;
const ok = () => { passed += 1; };

const db = await makeDb();
const as = asUser(db);
const one = async (sql) => (await db.query(sql)).rows[0];
const count = async (sql) => Number((await one(`select count(*)::int n from (${sql}) x`)).n);

// A owns the workspace, B is a member, C is not.
const [A, B, C] = [uid(1), uid(2), uid(3)];
const [W, W2] = [uid(600), uid(601)];
const [POST_A, POST_B, POST_B2] = [uid(801), uid(802), uid(803)];

await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${A}','a@x.dev','{"full_name":"Alice"}'), ('${B}','b@x.dev','{"full_name":"Bob"}'), ('${C}','c@x.dev','{"full_name":"Carol"}');
  insert into public.workspaces (id, owner_id, title, workspace_type) values
    ('${W}','${A}','Bangla sentiment','shared'), ('${W2}','${C}','Carol''s project','personal');
  insert into public.workspace_members (workspace_id, user_id, role) values
    ('${W}','${A}','owner'), ('${W}','${B}','member'), ('${W2}','${C}','owner');
  insert into public.contents (id, user_id, title, content, post_type, content_category, visibility_mode) values
    ('${POST_A}','${A}','Alice''s post','Text.','research_note','general_post','public'),
    ('${POST_B}','${B}','What did not work','Text.','negative_results','article','public'),
    ('${POST_B2}','${B}','Another one','Text.','negative_results','article','public');
`);

// ── The research brief ────────────────────────────────────────────────────
const brief = (user, q, h, t, ws = W) =>
  as(user, `select public.update_workspace_brief($1, $2, $3, $4)`, [ws, q, h, t]);

await brief(B, '  Can a small model classify Bangla sentiment?  ', 'Fine-tuned BanglaBERT beats a BiLSTM.', 'thesis');
const saved = await one(`select research_question, hypothesis, target_track from public.workspaces where id = '${W}'`);
assert.deepEqual(saved, { research_question: 'Can a small model classify Bangla sentiment?', hypothesis: 'Fine-tuned BanglaBERT beats a BiLSTM.', target_track: 'thesis' }); ok();
const seenByOwner = await as(A, `select research_question from public.workspaces where id = '${W}'`);
assert.equal(seenByOwner[0].research_question, 'Can a small model classify Bangla sentiment?'); ok();
await assert.rejects(brief(C, 'Mine now', null, null), /Only members of this workspace/); ok();
await assert.rejects(brief(B, 'x', null, 'nobel_prize'), /from the list/); ok();
await assert.rejects(brief(B, 'x'.repeat(1001), null, null), /1,000 characters/); ok();
await assert.rejects(brief(B, null, 'x'.repeat(2001), null), /2,000 characters/); ok();
await assert.rejects(as(null, `select public.update_workspace_brief('${W}', 'x', null, null)`), /permission denied/); ok();
// The table itself: still only the owner changes it directly.
assert.deepEqual(await as(B, `update public.workspaces set hypothesis = 'sneaky' where id = '${W}' returning id`), []); ok();
await assert.rejects(as(A, `update public.workspaces set target_track = 'nobel_prize' where id = '${W}'`), /workspaces_brief_check/); ok();
await brief(B, '', '   ', '');
assert.deepEqual(await one(`select research_question, hypothesis, target_track from public.workspaces where id = '${W}'`), { research_question: null, hypothesis: null, target_track: null }, 'empty text clears'); ok();
await brief(A, 'Can a small model classify Bangla sentiment?', null, 'conference');
console.log('BRIEF: any member writes it, outsiders and visitors cannot, limits and targets checked, empty clears');

// ── Seed papers ───────────────────────────────────────────────────────────
const addPaper = (user, fields) => {
  const row = { workspace_id: W, added_by: user, openalex_id: null, title: 'A paper', url: null, ...fields };
  const keys = Object.keys(row);
  return as(user, `insert into public.workspace_seed_papers (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, keys.map((key) => row[key]));
};

const [paper1] = await addPaper(B, { openalex_id: 'W2741809807', title: 'BanglaBERT', authors: 'A. Bhattacharjee, T. Hasan', year: 2022, venue: 'NAACL Findings', url: 'https://aclanthology.org/2022.findings-naacl.98', doi: '10.18653/v1/2022.findings-naacl.98' });
assert.ok(paper1.id); ok();
await assert.rejects(addPaper(B, { openalex_id: 'W2741809807', title: 'BanglaBERT again' }), /duplicate key|unique/); ok();
const [byHand] = await addPaper(A, { title: 'Lecture notes on sentiment', url: 'https://example.org/notes' });
assert.ok(byHand.id, 'added by hand, without an OpenAlex id'); ok();
assert.equal(await count(`select 1 from public.workspace_seed_papers where workspace_id = '${W}'`), 2); ok();
assert.deepEqual(await as(C, `select id from public.workspace_seed_papers`), [], 'an outsider sees none'); ok();
await assert.rejects(addPaper(C, { title: 'Spam' }), /row-level security/); ok();
await assert.rejects(addPaper(B, { added_by: A, title: 'In Alice\'s name' }), /row-level security/); ok();
await assert.rejects(addPaper(B, { title: 'Bad link', url: 'javascript:alert(1)' }), /workspace_seed_papers_url_check/); ok();
await assert.rejects(addPaper(B, { title: '   ' }), /workspace_seed_papers_title_check/); ok();

await as(B, `update public.workspace_seed_papers set note = 'The model we compare with.' where id = '${paper1.id}'`);
assert.equal((await one(`select note from public.workspace_seed_papers where id = '${paper1.id}'`)).note, 'The model we compare with.'); ok();
await assert.rejects(as(B, `update public.workspace_seed_papers set title = 'Renamed' where id = '${paper1.id}'`), /permission denied/); ok();
assert.deepEqual(await as(B, `update public.workspace_seed_papers set note = 'Mine' where id = '${byHand.id}' returning id`), [], 'a member cannot change another person\'s note'); ok();
assert.equal((await as(A, `update public.workspace_seed_papers set note = 'Owner note' where id = '${paper1.id}' returning id`)).length, 1, 'the owner can'); ok();
assert.deepEqual(await as(C, `delete from public.workspace_seed_papers where id = '${paper1.id}' returning id`), []); ok();
assert.deepEqual(await as(B, `delete from public.workspace_seed_papers where id = '${byHand.id}' returning id`), [], 'not the paper someone else added'); ok();
assert.equal((await as(A, `delete from public.workspace_seed_papers where id = '${paper1.id}' returning id`)).length, 1, 'the owner removes any'); ok();
const [paper2] = await addPaper(B, { openalex_id: 'W2741809807', title: 'BanglaBERT' });
assert.equal((await as(B, `delete from public.workspace_seed_papers where id = '${paper2.id}' returning id`)).length, 1, 'the adder removes their own'); ok();
console.log('SEED PAPERS: members add and see them, once per paper, outsiders cannot; only the note changes; adder or owner removes');

// ── The experiment log ────────────────────────────────────────────────────
const logExperiment = (user, fields) => {
  const row = { workspace_id: W, author_id: user, title: 'BiLSTM with GloVe', outcome: 'failed', ...fields };
  const keys = Object.keys(row);
  return as(user, `insert into public.workspace_experiments (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id, created_at, updated_at`, keys.map((key) => row[key]));
};

const [e1] = await logExperiment(B, { method: 'BiLSTM, 2 layers', dataset: 'BanglaSent 10k', setup: 'lr 1e-3, 20 epochs', result: 'F1 0.61', reason: 'Too little data for word vectors; trying BanglaBERT next.', link: 'https://github.com/example/run1' });
assert.ok(e1.id); ok();
await assert.rejects(logExperiment(B, { outcome: 'maybe' }), /workspace_experiments_outcome_check/); ok();
await assert.rejects(logExperiment(B, { link: 'ftp://files.example.org/x' }), /workspace_experiments_link_check/); ok();
await assert.rejects(logExperiment(B, { title: '' }), /workspace_experiments_title_check/); ok();
await assert.rejects(logExperiment(C, {}), /row-level security/); ok();
await assert.rejects(logExperiment(B, { author_id: A }), /row-level security/); ok();
assert.equal((await as(A, `select id from public.workspace_experiments where workspace_id = '${W}'`)).length, 1, 'the team sees it'); ok();
assert.deepEqual(await as(C, `select id from public.workspace_experiments`), []); ok();
await assert.rejects(as(null, `select id from public.workspace_experiments`), /permission denied/); ok();

// Only the author edits; the workspace, author and time never change.
assert.deepEqual(await as(A, `update public.workspace_experiments set result = 'F1 0.99' where id = '${e1.id}' returning id`), [], 'not even the owner edits it'); ok();
await as(B, `update public.workspace_experiments set result = 'F1 0.62 (macro)', outcome = 'partial' where id = '${e1.id}'`);
const edited = await one(`select result, outcome, created_at, updated_at from public.workspace_experiments where id = '${e1.id}'`);
assert.equal(edited.result, 'F1 0.62 (macro)'); assert.equal(edited.outcome, 'partial'); ok();
assert.ok(edited.updated_at > edited.created_at, 'the change time is kept'); ok();
await assert.rejects(as(B, `update public.workspace_experiments set workspace_id = '${W2}' where id = '${e1.id}'`), /permission denied/); ok();
await assert.rejects(as(B, `update public.workspace_experiments set author_id = '${A}' where id = '${e1.id}'`), /permission denied/); ok();
await assert.rejects(as(B, `update public.workspace_experiments set created_at = now() - interval '1 year' where id = '${e1.id}'`), /permission denied/); ok();

// Shared as a post: only a post by the entry's author.
await as(B, `update public.workspace_experiments set shared_post_id = '${POST_B}' where id = '${e1.id}'`);
assert.equal((await one(`select shared_post_id from public.workspace_experiments where id = '${e1.id}'`)).shared_post_id, POST_B); ok();
await assert.rejects(as(B, `update public.workspace_experiments set shared_post_id = '${POST_A}' where id = '${e1.id}'`), /Only a post by the person who logged/); ok();
await assert.rejects(logExperiment(B, { shared_post_id: POST_A }), /Only a post by the person who logged/); ok();
// Editing other fields keeps the link as it is.
await as(B, `update public.workspace_experiments set reason = 'Moved to BanglaBERT.' where id = '${e1.id}'`);
assert.equal((await one(`select shared_post_id from public.workspace_experiments where id = '${e1.id}'`)).shared_post_id, POST_B); ok();
// The post deleted: the entry stays, without the link.
await db.exec(`delete from public.contents where id = '${POST_B}'`);
assert.equal((await one(`select shared_post_id from public.workspace_experiments where id = '${e1.id}'`)).shared_post_id, null); ok();

// Delete: author or owner, nobody else.
const [e2] = await logExperiment(B, { title: 'Naive Bayes baseline', outcome: 'worked' });
const [e3] = await logExperiment(A, { title: 'Owner\'s run', outcome: 'worked' });
assert.deepEqual(await as(C, `delete from public.workspace_experiments where id = '${e2.id}' returning id`), []); ok();
assert.deepEqual(await as(B, `delete from public.workspace_experiments where id = '${e3.id}' returning id`), [], 'a member cannot delete the owner\'s entry'); ok();
assert.equal((await as(A, `delete from public.workspace_experiments where id = '${e2.id}' returning id`)).length, 1, 'the owner deletes any entry'); ok();
console.log('EXPERIMENTS: members log and see them, outsiders and visitors cannot; author edits; author or owner deletes; own posts only');

// ── Data download ─────────────────────────────────────────────────────────
await addPaper(B, { openalex_id: 'W1', title: 'Seed for the export' });
const [e4] = await logExperiment(B, { title: 'XLM-R', outcome: 'worked', shared_post_id: POST_B2 });
const exported = (await as(B, `select public.export_my_data() d`))[0].d;
assert.deepEqual(exported.workspace_seed_papers.map((p) => p.title), ['Seed for the export']); ok();
assert.deepEqual(exported.workspace_experiments.map((e) => e.title).sort(), ['BiLSTM with GloVe', 'XLM-R']); ok();
assert.equal(exported.workspaces_owned.length, 0); ok();
const ownerExport = (await as(A, `select public.export_my_data() d`))[0].d;
assert.equal(ownerExport.workspaces_owned[0].research_question, 'Can a small model classify Bangla sentiment?', 'the brief is in the owner\'s download'); ok();
assert.equal(ownerExport.workspace_experiments.length, 1); ok();
console.log('EXPORT: your seed papers and experiments are in your download; the brief comes with the workspaces you own');

// ── Account deletion: the team keeps the entries, without the name ───────
await as(B, `select public.delete_my_account('DELETE')`);
assert.equal(await count(`select 1 from public.profiles where id = '${B}'`), 0); ok();
const kept = await one(`select author_id, shared_post_id from public.workspace_experiments where id = '${e4.id}'`);
assert.deepEqual(kept, { author_id: null, shared_post_id: null }, 'kept without name; the post went with the account'); ok();
assert.equal(await count(`select 1 from public.workspace_experiments where workspace_id = '${W}'`), 3); ok();
assert.equal((await one(`select added_by from public.workspace_seed_papers where title = 'Seed for the export'`)).added_by, null); ok();
// Nobody edits an entry without an author; the owner may still delete it.
assert.deepEqual(await as(A, `update public.workspace_experiments set title = 'x' where id = '${e4.id}' returning id`), []); ok();
assert.equal((await as(A, `delete from public.workspace_experiments where id = '${e4.id}' returning id`)).length, 1); ok();
console.log('ACCOUNT DELETION: the papers and experiments stay in the workspace without the name');

// ── Running the file again changes nothing; deleting the workspace removes all ──
const snapshot = async () => one(`select
  (select count(*) from public.workspace_seed_papers)::int papers,
  (select count(*) from public.workspace_experiments)::int experiments,
  (select research_question from public.workspaces where id = '${W}') question`);
const before = await snapshot();
await applyMigration(db, '20261207000000_research_runbook.sql');
assert.deepEqual(await snapshot(), before); ok();
await db.exec(`delete from public.workspaces where id = '${W}'`);
assert.equal(await count(`select 1 from public.workspace_seed_papers where workspace_id = '${W}'`), 0); ok();
assert.equal(await count(`select 1 from public.workspace_experiments where workspace_id = '${W}'`), 0); ok();
console.log('RERUN AND CLEAN-UP: a second run keeps everything; a deleted workspace takes its runbook with it');

console.log(`\nALL RUNBOOK CHECKS PASSED: ${passed}`);

// 2 Dec 2026: the public pages (what people without an account can read),
// the new Terms date and the check on post types.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, asUser, uid } from './harness.mjs';

let passed = 0;
const ok = () => { passed += 1; };

const db = await makeDb();
const as = asUser(db);
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const NEW_TERMS = '2026-11-16';

// A: public, accepted the new Terms.   B: accepted only the old Terms.
// C: switched the public page off.     D: banned.   E: has no name.
const [A, B, C, D, E] = [uid(1), uid(2), uid(3), uid(4), uid(5)];
const [PUB, ABS, PRIV, BPOST, CPOST] = [uid(101), uid(102), uid(103), uid(104), uid(105)];

await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data, banned_until) values
    ('${A}','alice@x.dev','{"full_name":"Alice Rahman"}', null),
    ('${B}','bob@x.dev','{"full_name":"Bob"}', null),
    ('${C}','carol@x.dev','{"full_name":"Carol"}', null),
    ('${D}','dan@x.dev','{"full_name":"Dan"}', '2999-12-31'),
    ('${E}','eve@x.dev','{}', null);
  update public.profiles set department = 'CSE', bio = 'Works on NLP.', skills = 'AI, ML',
    google_scholar_url = 'https://scholar.google.com/citations?user=x' where id = '${A}';
  update public.profiles set public_profile = false where id = '${C}';
  insert into public.user_consents (user_id, terms_version, accepted_at, age_confirmed) values
    ('${A}','${NEW_TERMS}', now(), true), ('${B}','2026-10-16', now(), true), ('${C}','${NEW_TERMS}', now(), true),
    ('${D}','${NEW_TERMS}', now(), true), ('${E}','${NEW_TERMS}', now(), true);
  insert into public.contents (id, user_id, title, content, abstract, post_type, content_category, visibility_mode, keywords) values
    ('${PUB}','${A}','Open note','The full text of the note.',null,'research_note','general_post','public','nlp, bangla'),
    ('${ABS}','${A}','A preprint','Secret full text.','The abstract.','preprint','research_paper','abstract_only',null),
    ('${PRIV}','${A}','Private draft','Hidden.',null,'paper_draft','research_paper','private',null),
    ('${BPOST}','${B}','Bob''s public post','Text.',null,'research_note','general_post','public',null),
    ('${CPOST}','${C}','Carol''s public post','Text.',null,'research_note','general_post','public',null);
  insert into public.content_authors (content_id, profile_id, manual_name, author_order) values
    ('${PUB}','${B}',null,1), ('${PUB}',null,'Prof. Outside',2), ('${PUB}','${C}',null,3);
  insert into public.comments (content_id, user_id, comment_text) values ('${PUB}','${B}','A private remark');
  insert into public.content_attachments (content_id, file_url, storage_path, original_name, attachment_type) values
    ('${PUB}','https://x/file.pdf','uploads/a/file.pdf','file.pdf','pdf');
`);

const anon = (sql) => as(null, sql);
const profile = async (id) => (await anon(`select public.public_profile('${id}') p`))[0].p;
const post = async (id) => (await anon(`select public.public_post('${id}') p`))[0].p;

// Who is shown.
const alice = await profile(A);
assert.equal(alice.full_name, 'Alice Rahman'); assert.equal(alice.department, 'CSE'); ok();
assert.equal(await profile(B), null, 'has not accepted the Terms that explain the public page'); ok();
assert.equal(await profile(C), null, 'switched it off'); ok();
assert.equal(await profile(D), null, 'banned'); ok();
assert.equal(await profile(E), null, 'no name'); ok();
assert.equal(await profile(uid(999)), null, 'nobody'); ok();
console.log('WHO: only members who accepted the new Terms, kept the page on, have a name and are not banned');

// What a profile shows, and never shows.
const text = JSON.stringify(alice);
assert.ok(!text.includes('alice@x.dev'), 'no email address'); ok();
assert.ok(!('email' in alice) && !('batch' in alice) && !('office_hours' in alice)); ok();
assert.equal(alice.orcid_id, null, 'an ORCID iD only when verified'); ok();
assert.equal(alice.publication_count, null, 'no numbers before they were fetched'); ok();
assert.equal(alice.post_count, 2); ok();
assert.deepEqual(alice.posts.map((p) => p.title).sort(), ['A preprint', 'Open note'], 'no private post'); ok();
const listed = Object.fromEntries(alice.posts.map((p) => [p.title, p]));
assert.equal(listed['Open note'].excerpt, 'The full text of the note.'); ok();
assert.equal(listed['A preprint'].excerpt, null, 'abstract only: no text'); assert.equal(listed['A preprint'].abstract, 'The abstract.'); ok();
assert.ok(!text.includes('Secret full text') && !text.includes('Hidden.')); ok();
console.log('PROFILE: name, department, bio, links and public posts; no email, no private post, no hidden text');

// Posts.
const open = await post(PUB);
assert.equal(open.title, 'Open note'); assert.equal(open.content, 'The full text of the note.'); assert.equal(open.abstract_only, false); ok();
assert.equal(open.author.full_name, 'Alice Rahman'); assert.ok(!JSON.stringify(open).includes('@x.dev')); ok();
// Bob (not shown) and Carol (switched off) are counted, not named; the outside co-author is named.
assert.deepEqual(open.co_authors, [{ name: 'Prof. Outside', id: null }]); assert.equal(open.hidden_co_authors, 2); ok();
assert.equal(open.comment_count, 1); assert.equal(open.file_count, 1); ok();
assert.ok(!JSON.stringify(open).includes('A private remark') && !JSON.stringify(open).includes('file.pdf'), 'comments and files are only counted'); ok();
const abstractOnly = await post(ABS);
assert.equal(abstractOnly.content, null, 'no full text'); assert.equal(abstractOnly.abstract, 'The abstract.'); assert.equal(abstractOnly.abstract_only, true); ok();
assert.equal(await post(PRIV), null, 'private'); ok();
assert.equal(await post(BPOST), null, 'author not shown'); ok();
assert.equal(await post(CPOST), null, 'author switched the page off'); ok();
console.log('POSTS: public in full, abstract-only without the text, private never; files and comments only counted');

// The sitemap lists exactly the public pages.
const pages = await anon(`select kind, id from public.public_sitemap()`);
assert.deepEqual(pages.map((p) => `${p.kind}:${p.id}`).sort(), [`post:${PUB}`, `post:${ABS}`, `profile:${A}`].sort()); ok();
assert.equal((await anon(`select count(*)::int n from public.public_sitemap(1)`))[0].n, 1, 'limit'); ok();

// Switching the page off hides the member and their posts at once; on again shows them.
await as(A, `update public.profiles set public_profile = false where id = '${A}'`);
assert.equal(await profile(A), null); assert.equal(await post(PUB), null); ok();
assert.equal((await anon(`select count(*)::int n from public.public_sitemap()`))[0].n, 0); ok();
await as(A, `update public.profiles set public_profile = true where id = '${A}'`);
assert.equal((await post(PUB)).title, 'Open note'); ok();
// Nobody can switch someone else's page.
await as(B, `update public.profiles set public_profile = false where id = '${A}'`);
assert.equal((await one(`select public_profile from public.profiles where id = '${A}'`)).public_profile, true); ok();
// Accepting the new Terms makes Bob public.
await as(B, `select public.accept_terms('${NEW_TERMS}', true)`);
assert.equal((await profile(B)).full_name, 'Bob'); assert.equal((await post(PUB)).co_authors[0].name, 'Bob'); ok();
console.log('SWITCH: off hides everything at once; only the member can change it; accepting the new Terms makes an older account public');

// Visitors still cannot read the tables or use the helper.
await assert.rejects(anon(`select * from public.profiles`), /permission denied/); ok();
await assert.rejects(anon(`select * from public.contents`), /permission denied/); ok();
await assert.rejects(anon(`select public.profile_is_public('${A}')`), /permission denied/); ok();
await assert.rejects(as(A, `select public.profile_is_public('${A}')`), /permission denied/); ok();
for (const fn of ['public_profile(uuid)', 'public_post(uuid)', 'public_sitemap(integer)']) {
  assert.equal((await one(`select has_function_privilege('anon', 'public.${fn}', 'execute') x`)).x, true, fn);
  const settings = await one(`select prosecdef, proconfig from pg_proc where oid = 'public.${fn}'::regprocedure`);
  assert.equal(settings.prosecdef, true); assert.ok(settings.proconfig.some((c) => /^search_path=/.test(c)), `${fn}: fixed search path`);
}
ok();
console.log('GRANTS: visitors get the three functions only; the tables and the helper stay closed');

// The Terms date matches the app.
const appVersion = readFileSync(new URL('../../lib/legal.ts', import.meta.url), 'utf8').match(/TERMS_VERSION = "([0-9-]+)"/)[1];
assert.equal(appVersion, NEW_TERMS); assert.equal((await one(`select public.current_terms_version() v`)).v, appVersion); ok();

// Post types: the new ones are accepted; long or strange values are not.
for (const type of ['preprint', 'conference_paper', 'negative_results', 'teaching_material', 'opportunity']) {
  await as(A, `insert into public.contents (user_id, title, content, post_type, content_category, visibility_mode) values ('${A}', 'T', 'x', '${type}', 'general_post', 'public')`);
}
ok();
await assert.rejects(as(A, `insert into public.contents (user_id, title, content, post_type) values ('${A}', 'T', 'x', '${'x'.repeat(41)}')`), /contents_post_type_format/); ok();
await assert.rejects(as(A, `insert into public.contents (user_id, title, content, post_type) values ('${A}', 'T', 'x', '<b>bold</b>')`), /contents_post_type_format/); ok();
// Categories were already a fixed list; every new type uses one of them.
await assert.rejects(as(A, `insert into public.contents (user_id, title, content, content_category) values ('${A}', 'T', 'x', 'preprint')`), /contents_content_category_check/); ok();
console.log('POST TYPES: new kinds are stored; long or strange names are refused');

// Running the file again changes nothing.
const file = readFileSync(new URL('../../supabase/migrations/20261116000000_public_pages.sql', import.meta.url), 'utf8');
await as(A, `update public.profiles set public_profile = false where id = '${A}'`);
await db.exec(file);
assert.equal((await one(`select public_profile from public.profiles where id = '${A}'`)).public_profile, false, 'a member\'s choice is kept'); ok();
assert.equal((await one(`select count(*)::int n from pg_constraint where conname = 'contents_post_type_format'`)).n, 1); ok();
console.log('RERUN: second run keeps everything as it is');

console.log(`\nALL PUBLIC PAGE CHECKS PASSED: ${passed}`);

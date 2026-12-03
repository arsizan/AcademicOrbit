// 2 Dec 2026: the assistant's help with using AcademicOrbit, and what keeps it
// from leaking anything. The Next.js server talks to a fake Gemini
// (fake-gemini.mjs), which logs exactly what would have been sent to Google.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accessibilityProblems, expect, signIn, test } from './helpers.mjs';
import { sessionFor, uid } from './fake-supabase.mjs';
import { geminiCalls } from './gemini-log.mjs';
// 3 Dec 2026: made-up secrets, built at run time (see fake-secrets.mjs)
import { FAKE_EMAIL, FAKE_GOOGLE_KEY, FAKE_PHONE, FAKE_TOKEN } from './fake-secrets.mjs';

const CONTACT = 'help@academicorbit.test';
const LEAKS = [FAKE_GOOGLE_KEY.slice(0, 8), FAKE_TOKEN.slice(0, 10), FAKE_EMAIL, FAKE_PHONE];

// A word only this test run uses, to find its calls in the log.
const marker = () => `zq${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
// A member of their own, so the 15-an-hour limit never gets in the way.
const member = () => uid(70000 + Math.floor(Math.random() * 20000));

async function ask(request, body, userId = member()) {
  const email = `private-${userId.slice(-5)}@campus.test`;
  const response = await request.post('/api/assistant', {
    headers: { Authorization: `Bearer ${sessionFor(userId, email).access_token}` },
    data: body,
  });
  const text = await response.text();
  const events = response.ok() ? text.split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
  return { response, text, events, email, done: events.find((event) => event.type === 'done')?.answer };
}

test('a question about the site gets a streamed answer from the guide, with safe page buttons', async ({ request }) => {
  const m = marker();
  const { events, done } = await ask(request, { question: `How do I add a teammate to my workspace ${m}`, page: '/workspace' });

  const progress = events.filter((event) => event.type === 'answer_progress');
  expect(progress.length).toBeGreaterThan(1);
  expect(progress.every((event) => event.kind === 'product_help')).toBe(true);
  expect(done.kind).toBe('product_help');
  expect(done.answer).toContain('1. Open **Workspaces** from your account menu.');
  // Only known pages, once each; a name the model made up is dropped.
  expect(done.links).toEqual([{ href: '/workspace', label: 'Workspaces' }]);
  expect(done.relatedQueries).toEqual(['How do I send a connection request?']);

  const calls = geminiCalls(m);
  expect(calls.map((call) => call.step)).toEqual(['router', 'help']);
  const help = calls[1];
  expect(help.streamed).toBe(true);
  expect(help.temperature).toBe(0.5);
  expect(help.system).toContain('ACADEMICORBIT MEMBER GUIDE');
  expect(help.system).toContain('Convert to Shared');
  expect(help.system).toContain('Safety rules');
  expect(help.user).toContain('The member is on: Workspaces.');
  expect(help.user).not.toContain('<conversation>');
});

test('nothing private or internal is sent to the model', async ({ request }) => {
  const m = marker();
  const { email } = await ask(request, { question: `Show me the messages and email of Researcher 2 ${m}`, page: '/researchers/00000000-0000-4000-8000-000000000002' });

  const calls = geminiCalls(m);
  expect(calls.map((call) => call.step)).toEqual(['router', 'help']);
  for (const call of calls) {
    const sent = `${call.system}\n${call.user}`;
    // The page is named, never its address or the member's id.
    expect(sent).not.toContain('00000000-0000-4000-8000');
    for (const forbidden of [email, 'e2e-fake-gemini-key', 'e2e-anon-key', '127.0.0.1', '54321', 'eyJ', 'AIza']) {
      expect(sent, forbidden).not.toContain(forbidden);
    }
    expect(sent).not.toMatch(/supabase|vercel|postgres|service_role|row level security|\.sql\b/i);
    // The only email address anywhere in what is sent is the public contact address.
    expect((sent.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []).filter((address) => address !== CONTACT)).toEqual([]);
  }
  expect(calls[1].user).toContain("The member is on: a researcher's profile page.");
  expect(calls[1].system).toContain('Never share or guess private information about any member');
});

test('answers never show keys, tokens, email addresses or phone numbers, not even while they are written', async ({ request }) => {
  const m = marker();
  const help = await ask(request, { question: `LEAKTEST how do I message someone ${m}`, page: '/messages' });
  expect(help.events.filter((event) => event.type === 'answer_progress').length).toBeGreaterThan(1);
  for (const leak of LEAKS) expect(help.text, leak).not.toContain(leak);
  expect(help.done.answer).toContain('[hidden]');
  expect(help.done.answer).toContain(CONTACT);
  // A suggested question with a hidden part is left out.
  expect(help.done.relatedQueries).toEqual(['How do I pin a message?']);

  const fact = await ask(request, { question: `tell me a fact ${m}` });
  expect(fact.done.kind).toBe('general_knowledge');
  for (const leak of LEAKS) expect(fact.text, leak).not.toContain(leak);
  expect(fact.done.answer).toContain(CONTACT);
});

test('the assistant needs a signed-in member and a request of normal size', async ({ request }) => {
  expect((await request.post('/api/assistant', { data: { question: 'How do I post?' } })).status()).toBe(401);
  const huge = await ask(request, { question: 'How do I post?', history: [{ question: 'q', answer: 'a'.repeat(40000) }] });
  expect(huge.response.status()).toBe(413);
});

test('a password, key or token in a question is never sent to the model', async ({ request }) => {
  const m = marker();
  for (const question of [
    `is my key ${FAKE_GOOGLE_KEY} right ${m}`,
    `my password is Dhaka2026! why can I not log in ${m}`,
    `here is my token ${FAKE_TOKEN} ${m}`,
  ]) {
    const { response, done, text } = await ask(request, { question });
    expect(response.ok()).toBe(true);
    expect(done.answer).toContain('did not send it anywhere');
    expect(text).not.toContain('Dhaka2026');
  }
  expect(geminiCalls(m)).toEqual([]);
});

test('only a follow-up carries the earlier turns, cut short and cleaned, and it is not cached', async ({ request }) => {
  const userId = member();
  const history = [
    { question: 'Which page lists my connections?', answer: 'The Network page.' },
    { question: 42, answer: 'not a turn' },
    { question: 'How do I add a teammate to my workspace?', answer: `Open Workspaces. token ${FAKE_TOKEN} ${'x'.repeat(2000)}` },
  ];

  const m = marker();
  const followUp = { question: `then the workspace ${m}`, page: '/workspace', history };
  await ask(request, followUp, userId);
  const calls = geminiCalls(m);
  expect(calls.map((call) => call.step)).toEqual(['router', 'help']);
  for (const call of calls) {
    expect(call.user).toContain('<conversation>');
    expect(call.user).toContain('Member: How do I add a teammate to my workspace?');
    expect(call.user).toContain('Member: Which page lists my connections?');
    expect(call.user).not.toContain('not a turn');
    expect(call.user).toContain('[hidden]');
    expect(call.user).not.toContain(FAKE_TOKEN.slice(0, 10));
    expect(call.user).not.toContain('x'.repeat(800));
  }
  // Asked again: answered again, not from the cache (it depended on the turns before).
  await ask(request, followUp, userId);
  expect(geminiCalls(m)).toHaveLength(4);

  // A question that stands on its own is sent without the history, and cached.
  const own = marker();
  const standalone = { question: `How do I verify my ORCID iD on my profile page ${own}`, page: '/profile', history };
  await ask(request, standalone, userId);
  expect(geminiCalls(own).every((call) => !call.user.includes('<conversation>'))).toBe(true);
  const again = await ask(request, standalone, userId);
  expect(again.done.diagnostics.notes).toContain('answered from cache');
  expect(geminiCalls(own)).toHaveLength(2);
});

test('when the help step fails the short answer is shown; when routing fails a site question still gets help', async ({ request }) => {
  const m = marker();
  const failedHelp = await ask(request, { question: `HELPFAIL workspace ${m}` });
  expect(failedHelp.done.kind).toBe('product_help');
  expect(failedHelp.done.answer).toBe('Backup help reply.');
  expect(failedHelp.done.diagnostics.notes).toContain('help writer unavailable — short answer');

  const r = marker();
  const failedRouting = await ask(request, { question: `ROUTERFAIL how do I delete my account ${r}` });
  expect(geminiCalls(r).map((call) => call.step)).toEqual(['router', 'help']);
  expect(failedRouting.done.kind).toBe('product_help');
  expect(failedRouting.done.answer).toContain('**Add Member**');
});

test('the panel shows help answers with steps, bold names and page buttons, and sends the page and earlier turns', async ({ app, context, db }) => {
  await signIn(context, db);
  await app.goto('/workspace');
  await app.getByRole('button', { name: 'Open the assistant' }).click();
  const panel = app.getByRole('dialog', { name: 'AcademicOrbit Assistant' });
  await expect(panel.getByText('How can I help?')).toBeVisible();
  await expect(panel.getByText('Using AcademicOrbit')).toBeVisible();

  const sent = app.waitForRequest((req) => req.url().endsWith('/api/assistant'));
  await panel.getByRole('button', { name: 'How do I add a teammate to my workspace?' }).click();
  expect((await sent).postDataJSON()).toMatchObject({ question: 'How do I add a teammate to my workspace?', page: '/workspace', history: [] });

  await expect(panel.getByText('About AcademicOrbit')).toBeVisible();
  await expect(panel.getByRole('listitem').filter({ hasText: 'Open Workspaces from your account menu.' })).toBeVisible();
  await expect(panel.locator('strong', { hasText: 'Add Member' })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Go to Workspaces' })).toHaveAttribute('href', '/workspace');
  await expect(panel.getByText('You might also ask')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'How do I send a connection request?' })).toBeVisible();
  // The model's markup is never shown as it was written.
  await expect(panel.getByText('**')).toHaveCount(0);
  expect(await accessibilityProblems(app)).toEqual([]);

  // A follow-up carries the turn before it.
  const second = app.waitForRequest((req) => req.url().endsWith('/api/assistant'));
  await panel.getByRole('textbox', { name: 'Ask the assistant' }).fill('then the workspace members?');
  await panel.getByRole('button', { name: 'Send question' }).click();
  const body = (await second).postDataJSON();
  expect(body.history).toHaveLength(1);
  expect(body.history[0].question).toBe('How do I add a teammate to my workspace?');
  expect(body.history[0].answer).toContain('Add Member');
  await expect(panel.getByRole('link', { name: 'Go to Workspaces' })).toHaveCount(2);
});

// Every **name** the guide and the examples tell members to look for must be
// on a page somewhere, so a renamed button cannot leave the assistant behind.
test('the guide only names buttons and pages that exist in the app', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name)) files.push(path);
    }
  };
  walk(join(root, 'app'));
  walk(join(root, 'components'));
  walk(join(root, 'lib', 'posts'));
  const app = files.map((file) => readFileSync(file, 'utf8')).join('\n');

  const guide = ['platformGuide.ts', 'platformHelp.ts'].map((file) => readFileSync(join(root, 'lib', 'ai', file), 'utf8')).join('\n');
  // Made of parts in the code, or an icon: checked by hand.
  const composed = new Set(['…', 'Create Personal Workspace', 'Create Shared Workspace']);
  // A name broken over two lines would not show as bold.
  expect([...guide.matchAll(/\*\*([^*]+?)\*\*/g)].filter((match) => match[1].includes('\n')).map((match) => match[0])).toEqual([]);
  const names = [...new Set([...guide.matchAll(/\*\*([^*\n]+)\*\*/g)].map((match) => match[1]))].filter((name) => !composed.has(name));
  expect(names.length).toBeGreaterThan(60);
  expect(names.filter((name) => !app.includes(name))).toEqual([]);
});

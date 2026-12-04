// 2 Dec 2026: the public pages: a member's page and public posts, readable
// without an account (the data comes from tests/e2e/auth-server.mjs, which
// answers as the database's public_profile / public_post / public_sitemap).
import { accessibilityProblems, expect, signIn, test } from './helpers.mjs';
import { uid } from './fake-supabase.mjs';

const MEMBER = uid(2);
const POST = uid(2001);
const ABSTRACT_POST = uid(2002);

const structuredData = (app) =>
  app.locator('script[type="application/ld+json"]').evaluateAll((nodes) => nodes.map((node) => JSON.parse(node.textContent)));

test('a member\'s public page opens without an account and shows only public facts', async ({ app }) => {
  const response = await app.goto(`/scholar/${MEMBER}`);
  expect(response.status()).toBe(200);
  await expect(app).toHaveURL(new RegExp(`/scholar/${MEMBER}$`));
  await expect(app.getByRole('heading', { level: 1, name: 'Researcher 2' })).toBeVisible();
  await expect(app.getByText('Lecturer · Pabna University of Science and Technology · CSE')).toBeVisible();
  await expect(app.getByRole('link', { name: 'Bangla speech corpus' })).toHaveAttribute('href', `/post/${POST}`);
  await expect(app.getByRole('link', { name: /ORCID/ })).toHaveAttribute('href', 'https://orcid.org/0000-0002-1825-0097');
  // A link that is not http(s) is left out.
  await expect(app.getByRole('link', { name: /Website/ })).toHaveCount(0);
  expect(await app.content()).not.toContain('@test.dev');

  await expect(app).toHaveTitle(/^Researcher 2 · Lecturer/);
  await expect(app.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`/scholar/${MEMBER}$`));
  const person = (await structuredData(app)).find((item) => item['@type'] === 'ProfilePage');
  expect(person.mainEntity).toMatchObject({ '@type': 'Person', name: 'Researcher 2', jobTitle: 'Lecturer' });
  expect(await accessibilityProblems(app)).toEqual([]);
});

test('a public post shows its text; members-only parts are only counted', async ({ app }) => {
  await app.goto(`/post/${POST}`);
  await expect(app.getByRole('heading', { level: 1, name: 'Bangla speech corpus' })).toBeVisible();
  await expect(app.getByText('Ten hours of read speech.')).toBeVisible();
  await expect(app.getByText('Prof. Outside')).toBeVisible();
  await expect(app.getByText('and 1 more member')).toBeVisible();
  await expect(app.getByRole('link', { name: 'DOI: 10.1234/abcd.5678' })).toHaveAttribute('href', 'https://doi.org/10.1234/abcd.5678');
  await expect(app.getByRole('link', { name: 'Open in AcademicOrbit' })).toHaveAttribute('href', `/feed?post=${POST}`);
  await expect(app.getByText('Members can see 1 file, 2 comments')).toBeVisible();
  const article = (await structuredData(app)).find((item) => item.headline);
  expect(article).toMatchObject({ '@type': 'Article', headline: 'Bangla speech corpus' });
  expect(await accessibilityProblems(app)).toEqual([]);

  // "Open in AcademicOrbit" asks a visitor to log in first, then opens the post.
  await app.getByRole('link', { name: 'Open in AcademicOrbit' }).click();
  await expect(app).toHaveURL(/\/auth\/login\?next=%2Ffeed%3Fpost%3D/);
});

test('an abstract-only post shows the abstract, not the text', async ({ app }) => {
  await app.goto(`/post/${ABSTRACT_POST}`);
  await expect(app.getByRole('heading', { level: 1, name: 'A preprint on tokenizers' })).toBeVisible();
  await expect(app.getByText('We compare tokenizers.')).toBeVisible();
  await expect(app.getByText('The author shares the full text with members on request.')).toBeVisible();
  const article = (await structuredData(app)).find((item) => item.headline);
  expect(article['@type']).toBe('ScholarlyArticle');
});

test('pages that are not public say "not found"', async ({ app }) => {
  for (const path of [`/scholar/${uid(3)}`, `/post/${uid(2005)}`, '/scholar/not-an-id', '/post/123']) {
    const response = await app.goto(path);
    expect(response.status(), path).toBe(404);
    await expect(app.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
  }
});

test('the sitemap lists the public pages', async ({ request }) => {
  const xml = await (await request.get('/sitemap.xml')).text();
  for (const path of [`/scholar/${MEMBER}`, `/post/${POST}`, `/post/${ABSTRACT_POST}`, '/privacy']) {
    expect(xml).toContain(path);
  }
});

// 3 Dec 2026: the switch is in Settings now (was the profile)
test('members switch their public page off and on in Settings', async ({ app, context, db }) => {
  await signIn(context, db);
  db.tables.profiles.find((p) => p.id === db.U).public_profile = true;
  await app.goto('/settings');
  const toggle = app.getByRole('switch', { name: 'Public page' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(app.getByRole('link', { name: 'See your public page' })).toHaveAttribute('href', `/scholar/${db.U}`);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect.poll(() => db.tables.profiles.find((p) => p.id === db.U).public_profile).toBe(false);
  await expect(app.getByRole('link', { name: 'See your public page' })).toHaveCount(0);

  await toggle.click();
  await expect.poll(() => db.tables.profiles.find((p) => p.id === db.U).public_profile).toBe(true);
});

// 3 Dec 2026: Settings (was the profile)
test('before the database has the switch, Settings does not show it', async ({ app, context, db }) => {
  await signIn(context, db);
  await app.goto('/settings');
  await expect(app.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(app.getByRole('switch', { name: 'Public page' })).toHaveCount(0);
});

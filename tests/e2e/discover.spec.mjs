import { accessibilityProblems, expect, signIn, test } from './helpers.mjs';

/*
 * 7 Dec 2026: Discover's suggestions while typing and its result tabs (All,
 * Journal articles, Conference papers, ...). OpenAlex is not reached in these
 * tests: the page's calls to this site's /api/research routes are answered
 * here, and what the page asked for is checked.
 */

test.beforeEach(async ({ context, db }) => {
  await signIn(context, db);
});

function paper(id, title, type, venueType) {
  return {
    id, doi: null, title, abstract: 'An abstract.', tldr: null, year: 2024, publicationDate: '2024-01-01',
    type, venueType, authors: [{ name: 'A. Author', openalexId: null, orcid: null, institution: null }],
    journal: { name: venueType === 'conference' ? 'Some Conference' : 'Some Journal', openalexSourceId: null, issnL: null, publisher: null, twoYearMeanCitedness: null, hIndex: null, i10Index: null, isOpenAccess: false, isInDoaj: false },
    citationCount: 3, influentialCitationCount: null, isOpenAccess: false, pdfUrl: null, landingPageUrl: null, topics: [],
  };
}

async function fakeResearchApi(app) {
  const calls = { search: [], suggest: [] };
  await app.route(/\/api\/research\/suggest\?/, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q');
    calls.suggest.push(q);
    const suggestions = q.toLowerCase().startsWith('federated')
      ? ['federated learning', 'federated learning for healthcare', 'federated learning for medical imaging']
      : [];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ suggestions }) });
  });
  await app.route(/\/api\/research\?/, async (route) => {
    const url = new URL(route.request().url());
    const type = url.searchParams.get('type') || 'all';
    calls.search.push({ q: url.searchParams.get('q'), type, auth: Boolean(route.request().headers().authorization) });
    const papers = type === 'conference'
      ? [paper('W2', 'A conference paper on the topic', 'article', 'conference')]
      : [paper('W1', 'A journal article on the topic', 'article', 'journal'), paper('W3', 'A book on the topic', 'book', null)];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ query: url.searchParams.get('q'), category: type, totalFound: papers.length, papers, diagnostics: { openAlexOk: true, journalMetricsOk: true, semanticScholarOk: true, tookMs: 5, notes: [] } }),
    });
  });
  return calls;
}

test('suggestions appear while typing; a picked one is searched and remembered', async ({ app }) => {
  const calls = await fakeResearchApi(app);
  await app.goto('/discover');
  const box = app.getByRole('combobox', { name: 'Search the research literature' });
  await box.fill('federated lea');

  const list = app.getByRole('listbox', { name: 'Suggestions' });
  await expect(list.getByRole('option')).toHaveCount(3);
  expect(calls.suggest.at(-1)).toBe('federated lea');
  expect(await accessibilityProblems(app)).toEqual([]);

  // Down twice, Enter: the second suggestion is searched.
  await box.press('ArrowDown');
  await box.press('ArrowDown');
  await expect(list.getByRole('option', { name: 'federated learning for healthcare' })).toHaveAttribute('aria-selected', 'true');
  await box.press('Enter');
  await expect(app).toHaveURL(/\/discover\?q=federated\+learning\+for\+healthcare$/);
  await expect(app.getByRole('article').first()).toBeVisible();
  expect(calls.search.at(-1)).toEqual({ q: 'federated learning for healthcare', type: 'all', auth: true });

  // Later, the empty box offers it as a recent search.
  await box.fill('');
  await box.focus();
  await expect(list.getByRole('option', { name: /federated learning for healthcare/ })).toBeVisible();
  await box.press('Escape');
  await expect(list).toBeHidden();
});

test('tabs under the box show one kind of work, and each result says its kind', async ({ app }) => {
  const calls = await fakeResearchApi(app);
  await app.goto('/discover?q=rice%20disease');
  const tabs = app.getByRole('navigation', { name: 'Kinds of work' });
  await expect(tabs.getByRole('link')).toHaveText(['All', 'Journal articles', 'Conference papers', 'Books', 'Preprints', 'Reviews', 'Theses', 'Datasets', 'Others']);
  await expect(tabs.getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'page');
  await expect(app.getByRole('article').first()).toContainText('Journal article');
  await expect(app.getByRole('article').nth(1)).toContainText('Book');

  await tabs.getByRole('link', { name: 'Conference papers' }).click();
  await expect(app).toHaveURL(/\/discover\?q=rice\+disease&type=conference$/);
  await expect(app.getByRole('article')).toHaveCount(1);
  await expect(app.getByRole('article')).toContainText('Conference paper');
  expect(calls.search.at(-1)).toEqual({ q: 'rice disease', type: 'conference', auth: true });
  await expect(tabs.getByRole('link', { name: 'Conference papers' })).toHaveAttribute('aria-current', 'page');

  // Back to All: shown again without a new search.
  const before = calls.search.length;
  await tabs.getByRole('link', { name: 'All' }).click();
  await expect(app).toHaveURL(/\/discover\?q=rice\+disease$/);
  await expect(app.getByRole('article')).toHaveCount(2);
  expect(calls.search.length).toBe(before);
  expect(await accessibilityProblems(app)).toEqual([]);
});

test('no tabs before a search', async ({ app }) => {
  await fakeResearchApi(app);
  await app.goto('/discover');
  await expect(app.getByRole('heading', { name: 'Discover research' })).toBeVisible();
  await expect(app.getByRole('navigation', { name: 'Kinds of work' })).toHaveCount(0);
});

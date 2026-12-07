import { uid } from './fake-supabase.mjs';
import { accessibilityProblems, expect, signIn, test, waitForRpc } from './helpers.mjs';

/*
 * 7 Dec 2026: the workspace's Research Runbook: the research brief, seed
 * papers (by hand and from Discover), the experiment log, "Share as post"
 * (a Negative Results draft in the Feed's editor, linked after publishing)
 * and the handover summary.
 */

const W = uid(650);
const now = () => new Date().toISOString();

function addWorkspace(db, extra = {}) {
  db.tables.workspaces.push({ id: W, owner_id: db.U, title: 'Bangla sentiment', description: 'Sentiment of Bangla news comments.', research_area: 'NLP', status: 'active', due_date: null, workspace_type: 'shared', created_at: now(), updated_at: now(), ...extra });
  db.tables.workspace_members.push(
    { id: uid(651), workspace_id: W, user_id: db.U, role: 'owner', created_at: now() },
    { id: uid(652), workspace_id: W, user_id: uid(2), role: 'member', created_at: now() },
  );
}

test.beforeEach(async ({ context, db }) => {
  await signIn(context, db);
});

test('brief, a seed paper, an experiment, and "Share as post" as an edited Negative Results post', async ({ app, db }) => {
  addWorkspace(db);
  await app.goto('/workspace');
  await expect(app.getByRole('heading', { name: 'Bangla sentiment' })).toBeVisible();
  await expect(app.getByText('No research question yet.')).toBeVisible();
  await app.getByRole('button', { name: 'Open Runbook' }).click();

  // The brief: any member writes it, through the database function.
  await app.getByRole('button', { name: 'Write the brief' }).click();
  await app.getByLabel('Research question').fill('Can a small model classify Bangla sentiment?');
  await app.getByLabel('Hypothesis').fill('A fine-tuned BanglaBERT beats a BiLSTM.');
  await app.getByLabel('Target').selectOption('thesis');
  await app.getByRole('button', { name: 'Save brief' }).click();
  const [briefCall] = await waitForRpc(db, 'update_workspace_brief');
  expect(briefCall.args).toEqual({ p_workspace_id: W, p_research_question: 'Can a small model classify Bangla sentiment?', p_hypothesis: 'A fine-tuned BanglaBERT beats a BiLSTM.', p_target_track: 'thesis' });
  await expect(app.getByRole('button', { name: 'Edit brief' })).toBeVisible();
  await expect(app.getByText('Thesis', { exact: true })).toBeVisible();

  // A seed paper by hand, with a DOI.
  await app.getByRole('button', { name: 'Add a paper by hand' }).click();
  await app.getByLabel('Title', { exact: true }).fill('BanglaBERT: Language model pretraining');
  await app.getByLabel('DOI or link (optional)').fill('https://doi.org/10.18653/v1/2022.findings-naacl.98');
  await app.getByLabel('Why it matters (optional)').fill('The model we compare with.');
  await app.getByRole('button', { name: 'Add paper', exact: true }).click();
  const paperLink = app.getByRole('link', { name: /BanglaBERT: Language model pretraining/ });
  await expect(paperLink).toHaveAttribute('href', 'https://doi.org/10.18653/v1/2022.findings-naacl.98');
  expect(db.tables.workspace_seed_papers[0]).toMatchObject({ workspace_id: W, added_by: db.U, doi: '10.18653/v1/2022.findings-naacl.98', note: 'The model we compare with.' });

  // An experiment that failed.
  const logButton = app.getByRole('button', { name: 'Log experiment' });
  await app.getByLabel('What did you try?').fill('BiLSTM with GloVe');
  await expect(logButton).toBeDisabled();
  await app.getByRole('group', { name: 'How did it go?' }).getByRole('button', { name: 'Failed' }).click();
  await app.getByLabel('Method or approach').fill('BiLSTM, 2 layers');
  await app.getByLabel('Data', { exact: true }).fill('BanglaSent 10k');
  await app.getByLabel('Result', { exact: true }).fill('F1 0.61');
  await app.getByLabel('Why, and what you changed next').fill('Too little data for word vectors. Trying BanglaBERT next.');
  await logButton.click();
  const entry = app.getByRole('article', { name: 'BiLSTM with GloVe' });
  await expect(entry.getByText('Failed', { exact: true })).toBeVisible();
  expect(db.tables.workspace_experiments[0]).toMatchObject({ workspace_id: W, author_id: db.U, outcome: 'failed', title: 'BiLSTM with GloVe' });

  // The outcome buttons above the log.
  await app.getByRole('button', { name: 'Worked (0)', exact: true }).click();
  await expect(app.getByText('None with this outcome')).toBeVisible();
  await app.getByRole('button', { name: 'All (1)', exact: true }).click();
  await expect(entry).toBeVisible();
  expect(await accessibilityProblems(app)).toEqual([]);

  // The overview shows the brief.
  await app.getByRole('button', { name: 'Overview', exact: true }).click();
  // (The Runbook stays on the page, hidden, so a half-written entry is kept.)
  await expect(app.getByText('Can a small model classify Bangla sentiment?').filter({ visible: true })).toBeVisible();
  await app.getByRole('button', { name: 'Runbook', exact: true }).click();

  // Share as post: the Feed's editor opens with a draft; nothing is posted yet.
  await entry.getByRole('button', { name: /Share as post/ }).click();
  await expect(app).toHaveURL(/\/feed\?compose=experiment$/);
  const editor = app.getByRole('dialog', { name: 'Create post' });
  await expect(editor.getByText('Drafted from your experiment log')).toBeVisible();
  await expect(editor.getByLabel('What are you sharing?')).toHaveValue('negative_results');
  await expect(editor.getByLabel('Title', { exact: true })).toHaveValue('What did not work: BiLSTM with GloVe');
  await expect(editor.getByLabel('Post text')).toHaveValue(/Method: BiLSTM, 2 layers/);
  await expect(editor.getByLabel('Post text')).toHaveValue(/Why it did not work, and what we changed: Too little data/);
  await expect(editor.getByLabel('Topics')).toHaveValue('NLP');
  expect(db.rpcCalls.filter((call) => call.fn === 'create_post')).toHaveLength(0);

  // The member edits it and publishes it; the entry then links to the post.
  await editor.getByLabel('Title', { exact: true }).fill('What did not work: BiLSTM on Bangla news comments');
  await editor.getByRole('button', { name: 'Publish Post' }).click();
  const [post] = await waitForRpc(db, 'create_post');
  expect(post.args).toMatchObject({ p_post_type: 'negative_results', p_content_category: 'article', p_title: 'What did not work: BiLSTM on Bangla news comments' });
  await expect.poll(() => db.tables.workspace_experiments[0].shared_post_id).toBe(post.args.p_id);
  await expect(app.getByText('Your post is published, and the experiment log links to it.')).toBeVisible();
  await expect(editor).toBeHidden();
  await expect(app).toHaveURL(/\/feed$/);

  await app.goto(`/workspace?workspaceId=${W}&tab=runbook`);
  await expect(app.getByRole('link', { name: 'Shared as a post: view it' })).toHaveAttribute('href', `/feed?post=${post.args.p_id}`);
  await expect(app.getByRole('button', { name: /Share as post/ })).toHaveCount(0);
});

test('closing the draft posts nothing and links nothing', async ({ app, db }) => {
  addWorkspace(db);
  db.tables.workspace_experiments.push({ id: uid(660), workspace_id: W, author_id: db.U, title: 'Naive Bayes baseline', method: null, dataset: null, setup: null, result: 'F1 0.70', outcome: 'worked', reason: null, link: null, shared_post_id: null, created_at: now(), updated_at: now() });
  // Someone else's entry: no "Share as post" or "Edit" for me, but the owner may delete it.
  db.tables.workspace_experiments.push({ id: uid(661), workspace_id: W, author_id: uid(2), title: 'Their run', method: null, dataset: null, setup: null, result: null, outcome: 'partial', reason: null, link: null, shared_post_id: null, created_at: now(), updated_at: now() });

  await app.goto(`/workspace?workspaceId=${W}&tab=runbook`);
  const theirs = app.getByRole('article', { name: 'Their run' });
  await expect(theirs.getByText('Partly worked', { exact: true })).toBeVisible();
  await expect(theirs.getByRole('button', { name: /Share as post|Edit/ })).toHaveCount(0);
  await expect(theirs.getByRole('button', { name: /Delete/ })).toBeVisible();

  await app.getByRole('article', { name: 'Naive Bayes baseline' }).getByRole('button', { name: /Share as post/ }).click();
  const editor = app.getByRole('dialog', { name: 'Create post' });
  await expect(editor.getByLabel('What are you sharing?')).toHaveValue('research_note');
  await editor.getByRole('button', { name: 'Close the post editor' }).click();
  await app.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(editor).toBeHidden();
  expect(db.rpcCalls.filter((call) => call.fn === 'create_post')).toHaveLength(0);
  expect(db.tables.workspace_experiments[0].shared_post_id).toBeNull();
  const draft = await app.evaluate(() => window.sessionStorage.getItem('academicorbit.runbook.postDraft'));
  expect(draft).toBeNull();
});

test('Discover: "Add to workspace" keeps a result with the seed papers, once', async ({ app, db }) => {
  addWorkspace(db);
  await app.route(/\/api\/research\?/, async (route) => {
    const paper = {
      id: 'W1', doi: '10.1000/xyz123', title: 'A journal article on the topic', abstract: 'An abstract.', tldr: null, year: 2024, publicationDate: '2024-01-01',
      type: 'article', venueType: 'journal', authors: [{ name: 'A. Author', openalexId: null, orcid: null, institution: null }, { name: 'B. Author', openalexId: null, orcid: null, institution: null }],
      journal: { name: 'Some Journal', openalexSourceId: null, issnL: null, publisher: null, twoYearMeanCitedness: null, hIndex: null, i10Index: null, isOpenAccess: false, isInDoaj: false },
      citationCount: 3, influentialCitationCount: null, isOpenAccess: false, pdfUrl: null, landingPageUrl: 'https://example.org/paper', topics: [],
    };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ query: 'sentiment', category: 'all', totalFound: 1, papers: [paper], diagnostics: { openAlexOk: true, journalMetricsOk: true, semanticScholarOk: true, tookMs: 5, notes: [] } }) });
  });

  await app.goto('/discover?q=sentiment');
  const card = app.getByRole('article').filter({ hasText: 'A journal article on the topic' });
  await card.getByRole('button', { name: 'Add to workspace' }).click();
  await expect(card.getByText('Keep it with the seed papers of:')).toBeVisible();
  expect(await accessibilityProblems(app)).toEqual([]);
  await card.getByRole('button', { name: 'Bangla sentiment' }).click();
  await expect(app.getByText('Added to "Bangla sentiment".', { exact: false })).toBeVisible();
  expect(db.tables.workspace_seed_papers).toHaveLength(1);
  expect(db.tables.workspace_seed_papers[0]).toMatchObject({ workspace_id: W, added_by: db.U, openalex_id: 'W1', doi: '10.1000/xyz123', title: 'A journal article on the topic', authors: 'A. Author, B. Author', year: 2024, venue: 'Some Journal', url: 'https://example.org/paper' });
  await expect(card.getByRole('button', { name: 'Added to workspace' })).toBeVisible();

  // The same paper again: kept once.
  await card.getByRole('button', { name: 'Added to workspace' }).click();
  await card.getByRole('button', { name: 'Bangla sentiment' }).click();
  await expect(app.getByText('This paper is already in "Bangla sentiment".')).toBeVisible();
  expect(db.tables.workspace_seed_papers).toHaveLength(1);
});

test('the handover summary has the brief, the experiments, the papers and the next steps, and prints', async ({ app, db }) => {
  addWorkspace(db, { research_question: 'Can a small model classify Bangla sentiment?', hypothesis: 'BanglaBERT beats a BiLSTM.', target_track: 'conference' });
  db.tables.workspace_seed_papers.push({ id: uid(670), workspace_id: W, added_by: uid(2), openalex_id: 'W9', doi: '10.1000/abc', title: 'BanglaBERT', authors: 'A. Bhattacharjee', year: 2022, venue: 'NAACL Findings', url: null, note: 'The baseline.', created_at: now() });
  db.tables.workspace_experiments.push(
    { id: uid(671), workspace_id: W, author_id: db.U, title: 'BiLSTM with GloVe', method: 'BiLSTM', dataset: 'BanglaSent', setup: null, result: 'F1 0.61', outcome: 'failed', reason: 'Too little data.', link: 'https://github.com/example/run1', shared_post_id: null, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' },
    { id: uid(672), workspace_id: W, author_id: uid(2), title: 'Fine-tuned BanglaBERT', method: null, dataset: 'BanglaSent', setup: 'lr 2e-5', result: 'F1 0.84', outcome: 'worked', reason: null, link: null, shared_post_id: null, created_at: '2026-12-03T10:00:00Z', updated_at: '2026-12-03T10:00:00Z' },
  );
  db.tables.workspace_tasks.push(
    { id: uid(673), workspace_id: W, title: 'Collect data', description: null, status: 'completed', priority: 'high', due_date: null, assigned_to: db.U, created_by: db.U, created_at: now(), updated_at: now() },
    { id: uid(674), workspace_id: W, title: 'Write the paper', description: null, status: 'todo', priority: 'medium', due_date: '2027-01-15', assigned_to: uid(2), created_by: db.U, created_at: now(), updated_at: now() },
  );
  db.tables.workspace_milestones.push({ id: uid(675), workspace_id: W, created_by: db.U, title: 'Submit to the conference', description: null, status: 'planned', due_date: '2027-02-01', created_at: now(), updated_at: now() });

  await app.goto(`/workspace/handover?workspaceId=${W}`);
  await expect(app.getByRole('heading', { level: 1, name: 'Bangla sentiment' })).toBeVisible();
  const summary = app.locator('#handover-summary');
  await expect(summary.getByText('Can a small model classify Bangla sentiment?')).toBeVisible();
  await expect(summary.getByText('Conference paper')).toBeVisible();
  await expect(summary.getByText('2 logged: 1 worked, 1 failed, 0 partly worked. Oldest first.')).toBeVisible();
  await expect(summary.getByRole('heading', { name: /^1\. BiLSTM with GloVe/ })).toBeVisible();
  await expect(summary.getByRole('heading', { name: /^2\. Fine-tuned BanglaBERT/ })).toBeVisible();
  await expect(summary.getByText('1 of 2 tasks done (50%).')).toBeVisible();
  await expect(summary.getByText('Milestone: Submit to the conference')).toBeVisible();
  await expect(summary.getByText('Write the paper')).toBeVisible();
  await expect(summary.getByText('Why: The baseline.')).toBeVisible();
  expect(await accessibilityProblems(app)).toEqual([]);

  await app.evaluate(() => {
    window.__printed = 0;
    window.print = () => { window.__printed += 1; };
  });
  await app.getByRole('button', { name: 'Print or save as PDF' }).click();
  expect(await app.evaluate(() => window.__printed)).toBe(1);
  await expect(app.getByRole('link', { name: 'Back to the workspace' })).toHaveAttribute('href', `/workspace?workspaceId=${W}&tab=runbook`);

  // Not a member (or no such workspace): nothing is shown.
  await app.goto(`/workspace/handover?workspaceId=${uid(999)}`);
  await expect(app.getByRole('heading', { name: 'Handover summary not found' })).toBeVisible();
});

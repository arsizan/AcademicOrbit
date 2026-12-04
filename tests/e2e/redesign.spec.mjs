import { accessibilityProblems, expect, signIn, test } from './helpers.mjs';
import { uid } from './fake-supabase.mjs';

/*
 * 3 Dec 2026: the changes of 3 Dec 2026: the home page's moving subjects and
 * floating sections, the login page fitting one screen, the Feed after
 * logging in, the profile reminder, the pop-up post editor, "Show more",
 * co-authors, plain topic tags, the Menu on every page, Settings, and the
 * profile's tabs and steady left column.
 */

const me = (db) => db.tables.profiles.find((p) => p.id === db.U);

function completeProfile(db) {
  Object.assign(me(db), {
    bio: 'I study language models.', research_area: 'NLP', expertise: 'Transformers',
    profile_pic_url: '/logos/academicorbit-logo.png', batch: '2021', session: '2021-22',
  });
}

/** True when nothing is drawn over the element's middle. */
function onTop(locator) {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Boolean(hit && (hit === el || el.contains(hit)));
  });
}

// ── Home page ──────────────────────────────────────────────────────────────

test('the subjects move from left to right without end, and stop for reduced motion', async ({ app }) => {
  await app.setViewportSize({ width: 1280, height: 800 });
  await app.goto('/');
  const section = app.getByRole('region', { name: 'Research disciplines' });
  const track = section.locator('.marquee-track');
  await expect(track.locator('ul')).toHaveCount(3);
  // The copies are only there for the loop: screen readers hear the list once.
  await expect(track.locator('ul').nth(0)).not.toHaveAttribute('aria-hidden', 'true');
  await expect(track.locator('ul').nth(1)).toHaveAttribute('aria-hidden', 'true');
  await expect(track.locator('ul').nth(2)).toHaveAttribute('aria-hidden', 'true');
  expect(await track.evaluate((el) => getComputedStyle(el).animationName)).toBe('marquee-right');
  // It moves to the right.
  const x1 = await track.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
  await app.waitForTimeout(700);
  const x2 = await track.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
  expect(x2).toBeGreaterThan(x1);

  await app.emulateMedia({ reducedMotion: 'reduce' });
  await expect(track).toBeHidden();
  await expect(section.locator('ul').last()).toBeVisible();
});

test('the home page sections float in when scrolled to', async ({ app }) => {
  await app.setViewportSize({ width: 1280, height: 800 });
  await app.goto('/');
  const faq = app.locator('.reveal, .reveal-left').last();
  await expect(faq).not.toHaveClass(/is-visible/);
  expect(Number(await faq.evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(0.5);
  await faq.scrollIntoViewIfNeeded();
  await expect(faq).toHaveClass(/is-visible/);
  await expect.poll(() => faq.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
});

// ── Login page ─────────────────────────────────────────────────────────────

for (const [width, height] of [[1366, 657], [1536, 730], [1920, 975]]) {
  test(`the login page fits one screen (${width}×${height})`, async ({ app }) => {
    await app.setViewportSize({ width, height });
    await app.goto('/auth/login');
    await expect(app.getByRole('button', { name: 'Login' })).toBeVisible();
    // Privacy and Terms at the left, and the last point at the right, without scrolling.
    for (const link of [app.getByRole('link', { name: 'Privacy', exact: true }), app.getByRole('link', { name: 'Terms', exact: true })]) {
      const box = await link.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual(height);
    }
    const sky = app.getByRole('complementary', { name: 'About AcademicOrbit' });
    const lastPoint = await sky.getByText('Search 250 million published works').boundingBox();
    expect(lastPoint.y + lastPoint.height).toBeLessThanOrEqual(height);
    const headline = await sky.getByText(/Where research finds its/).boundingBox();
    expect(headline.y).toBeGreaterThan(0);
    expect(await app.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height + 1);
  });
}

// ── After logging in: the Feed, and the reminder ───────────────────────────

test('logging in opens the Feed, where an incomplete profile gets a reminder that can be closed', async ({ app, db }) => {
  await app.setViewportSize({ width: 1280, height: 800 });
  await app.goto('/auth/login');
  await expect(app.getByTestId('security-check')).toHaveAttribute('data-token', /test-token-/);
  await app.getByLabel('Email').fill(me(db).email);
  await app.getByLabel('Password').fill('Correct-Horse-1');
  await app.getByRole('button', { name: 'Login' }).click();
  await expect(app).toHaveURL(/\/feed$/);

  const reminder = app.getByRole('complementary', { name: 'Complete your profile' });
  await expect(reminder).toBeVisible();
  await expect(reminder.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  await expect(reminder).toContainText('Still missing: Bio, Research area, Expertise and 3 more.');
  await expect(reminder.getByRole('link', { name: 'Complete profile' })).toHaveAttribute('href', '/onboarding?next=/feed');
  // It covers nothing of the Feed (the side columns' links and buttons).
  for (const column of ['Your profile and shortcuts', 'Trending topics and suggestions']) {
    const controls = app.getByRole('region', { name: column }).first().locator('a, button');
    for (let i = 0; i < (await controls.count()); i++) {
      const control = controls.nth(i);
      const box = await control.boundingBox();
      if (!box || box.y + box.height > 800 || box.y < 60) continue;
      expect(await onTop(control), `${column}: ${await control.innerText()}`).toBe(true);
    }
  }

  await reminder.getByRole('button', { name: 'Close the reminder' }).click();
  await expect(reminder).toHaveCount(0);
  await app.reload();
  await expect(app.getByRole('article').first()).toBeVisible();
  await expect(app.getByRole('complementary', { name: 'Complete your profile' })).toHaveCount(0);
});

test('a complete profile gets no reminder; an unfinished setup still opens the setup form', async ({ app, context, db }) => {
  await signIn(context, db);
  completeProfile(db);
  await app.goto('/feed');
  await expect(app.getByRole('article').first()).toBeVisible();
  await expect(app.getByRole('complementary', { name: 'Complete your profile' })).toHaveCount(0);

  me(db).onboarding_completed = false;
  await app.goto('/feed');
  await expect(app).toHaveURL(/\/onboarding\?next=(\/|%2F)feed$/);
});

// ── The post editor ────────────────────────────────────────────────────────

test('the post editor is a pop-up, and closing an unfinished post asks first', async ({ app, context, db }) => {
  await signIn(context, db);
  await app.goto('/feed');
  const editor = app.getByRole('dialog', { name: 'Create post' });

  // Nothing written: it simply closes.
  await app.getByRole('button', { name: 'Create new post' }).click();
  await expect(editor).toBeVisible();
  await expect(app.getByLabel('What are you sharing?')).toBeFocused();
  await app.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(app.getByRole('button', { name: 'Create new post' })).toBeFocused();

  // Something written: "Continue editing" keeps it, "Close" drops it.
  await app.getByRole('button', { name: 'Create new post' }).click();
  await editor.getByLabel('Title', { exact: true }).fill('Half a thought');
  await app.keyboard.press('Escape');
  const question = app.getByRole('alertdialog', { name: 'Are you sure to close this post?' });
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Continue editing' }).click();
  await expect(editor.getByLabel('Title', { exact: true })).toHaveValue('Half a thought');

  await editor.getByRole('button', { name: 'Close the post editor' }).click();
  await question.getByRole('button', { name: 'Close' }).click();
  await expect(editor).toHaveCount(0);
  await app.getByRole('button', { name: 'Create new post' }).click();
  await expect(editor.getByLabel('Title', { exact: true })).toHaveValue('');
  expect(await accessibilityProblems(app)).toEqual([]);
});

test('/feed?compose=1 opens the editor at once', async ({ app, context, db }) => {
  await signIn(context, db);
  await app.goto('/feed?compose=1');
  await expect(app.getByRole('dialog', { name: 'Create post' })).toBeVisible();
  await expect(app.getByLabel('What are you sharing?')).toBeFocused();
});

// ── Reading posts ──────────────────────────────────────────────────────────

test('a long abstract shows two lines and "Show more"; topics are plain words', async ({ app, context, db }) => {
  await signIn(context, db);
  const post = db.tables.contents[0];
  post.abstract = 'A long abstract about the method, the data and the results. '.repeat(12);
  post.keywords = 'nlp, bangla';
  await app.setViewportSize({ width: 1280, height: 900 });
  await app.goto('/feed');
  const card = app.getByRole('article', { name: post.title, exact: true });
  const more = card.getByRole('button', { name: 'Show more' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  const abstract = card.getByText(/A long abstract about the method/);
  const folded = (await abstract.boundingBox()).height;
  await more.click();
  await expect(card.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
  expect((await abstract.boundingBox()).height).toBeGreaterThan(folded * 3);

  // (The # is not read out.)
  const tag = card.getByRole('link', { name: 'nlp', exact: true });
  await expect(tag).toHaveAttribute('href', '/topic?tag=nlp');
  const look = await tag.evaluate((el) => ({ radius: getComputedStyle(el).borderRadius, background: getComputedStyle(el).backgroundColor, border: getComputedStyle(el).borderTopWidth }));
  expect(look).toEqual({ radius: '0px', background: 'rgba(0, 0, 0, 0)', border: '0px' });
});

test('co-authors: members open their profile, others say they have no account', async ({ app, context, db }) => {
  await signIn(context, db);
  const post = db.tables.contents[0];
  db.tables.content_authors.push(
    { id: uid(9300), content_id: post.id, profile_id: uid(3), manual_name: null, author_order: 1, author_role: 'co_author' },
    { id: uid(9301), content_id: post.id, profile_id: null, manual_name: 'Outside Person', author_order: 2, author_role: 'co_author' },
  );
  await app.goto('/feed');
  const card = app.getByRole('article', { name: post.title, exact: true });

  await card.getByRole('button', { name: 'Outside Person' }).click();
  await expect(card.getByRole('status').filter({ hasText: 'This person has no account in AcademicOrbit' })).toBeVisible();
  await app.keyboard.press('Escape');
  await expect(card.getByText('This person has no account in AcademicOrbit')).toHaveCount(0);

  await card.getByRole('button', { name: 'Researcher 3', exact: true }).click();
  await expect(app).toHaveURL(new RegExp(`/researchers/${uid(3)}$`));
});

// ── Menu and Settings ──────────────────────────────────────────────────────

for (const width of [1440, 390]) {
  test(`the Menu is on every page and leads to Settings (${width} px)`, async ({ app, context, db }) => {
    await signIn(context, db);
    await app.setViewportSize({ width, height: 860 });
    for (const path of ['/profile', '/messages', '/workspace', '/notifications']) {
      await app.goto(path);
      await expect(app.getByRole('button', { name: 'Menu', exact: true }), path).toBeVisible();
    }
    await app.goto('/profile');
    await expect(app.getByRole('heading', { name: 'Test Me' })).toBeVisible();
    await app.getByRole('button', { name: 'Menu', exact: true }).click();
    const menu = app.getByRole('dialog', { name: 'Menu' });
    await expect(menu.getByRole('link', { name: /^Your profile/ })).toHaveAttribute('aria-current', 'page');
    for (const name of ['Feed', 'Discover', 'Researchers', 'Network', 'Requests', 'Messages', 'Notifications', 'Search', 'Workspaces', 'Mentorship']) {
      await expect(menu.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
    }
    await expect(menu.getByRole('button', { name: 'Log out' })).toBeVisible();
    expect(await accessibilityProblems(app)).toEqual([]);
    await menu.getByRole('link', { name: /^Settings/ }).click();
    await expect(app).toHaveURL(/\/settings$/);
    await expect(app.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  });
}

test('the account menu has Settings; Settings has the account actions', async ({ app, context, db }) => {
  await signIn(context, db);
  db.admins.add(db.U);
  me(db).public_profile = false;
  await app.goto('/feed');
  await expect(app.getByRole('article').first()).toBeVisible();
  await app.getByRole('button', { name: /^Your account/ }).click();
  await app.getByRole('menuitem', { name: 'Settings' }).click();
  await expect(app).toHaveURL(/\/settings$/);

  await expect(app.getByRole('switch', { name: 'Public page' })).toHaveAttribute('aria-checked', 'false');
  await expect(app.getByRole('link', { name: /^Change password/ })).toHaveAttribute('href', '/auth/forgot-password');
  await expect(app.getByRole('button', { name: /^Download my data/ })).toBeVisible();
  await expect(app.getByRole('link', { name: /^Admin console/ })).toHaveAttribute('href', '/admin');
  await expect(app.getByRole('link', { name: /^Profile details/ })).toHaveAttribute('href', '/onboarding?next=/settings');
  await expect(app.getByRole('button', { name: 'Delete my account…' })).toBeVisible();
  expect(await accessibilityProblems(app)).toEqual([]);

  // The profile no longer has these.
  await app.goto('/profile');
  await expect(app.getByRole('heading', { name: 'Test Me' })).toBeVisible();
  await expect(app.getByRole('button', { name: /Download my data/ })).toHaveCount(0);
  await expect(app.getByRole('switch', { name: 'Public page' })).toHaveCount(0);
  await expect(app.getByRole('link', { name: 'Settings', exact: true })).toHaveAttribute('href', '/settings');
});

test('Settings logs out', async ({ app, context, db }) => {
  await signIn(context, db);
  await app.goto('/settings');
  await app.getByRole('button', { name: /^Log out/ }).click();
  await expect(app).toHaveURL(/\/auth\/login$/);
});

// ── Profile ────────────────────────────────────────────────────────────────

test('the profile opens on Posts (the person\'s posts, newest first); Research has the cards', async ({ app, context, db }) => {
  await signIn(context, db);
  await app.setViewportSize({ width: 1280, height: 860 });
  await app.goto('/profile');
  const postsTab = app.getByRole('tab', { name: 'Posts' });
  const researchTab = app.getByRole('tab', { name: 'Research' });
  await expect(postsTab).toHaveAttribute('aria-selected', 'true');

  const mine = db.tables.contents.filter((c) => c.user_id === db.U).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const panel = app.getByRole('tabpanel', { name: 'Posts' });
  await expect(panel.getByRole('article')).toHaveCount(mine.length);
  await expect(panel.getByRole('article').first()).toHaveAccessibleName(mine[0].title);
  await expect(panel.getByRole('link', { name: /Share your research/ })).toHaveAttribute('href', '/feed?compose=1');
  await expect(app.getByRole('heading', { name: 'Research Metrics' })).toBeHidden();
  expect(await accessibilityProblems(app)).toEqual([]);

  // Arrow keys move between the tabs; the address keeps the open tab.
  await postsTab.focus();
  await app.keyboard.press('ArrowRight');
  await expect(researchTab).toBeFocused();
  await expect(researchTab).toHaveAttribute('aria-selected', 'true');
  await expect(app).toHaveURL(/\/profile\?tab=research$/);
  await expect(app.getByRole('heading', { name: 'Research Metrics' })).toBeVisible();
  await expect(app.getByRole('heading', { name: 'About / Bio' })).toBeVisible();
  expect(await accessibilityProblems(app)).toEqual([]);

  // Edit Profile goes to the Research tab, where the bio is.
  await postsTab.click();
  await app.getByRole('button', { name: 'Edit Profile' }).click();
  await expect(researchTab).toHaveAttribute('aria-selected', 'true');
  await expect(app.getByLabel('Bio')).toBeVisible();
});

test('the profile says what is missing, and drops the card at 100%', async ({ app, context, db }) => {
  await signIn(context, db);
  await app.goto('/profile');
  const bar = app.getByRole('progressbar', { name: 'Profile Completeness' });
  await expect(bar).toHaveAttribute('aria-valuenow', '50');
  await expect(app.getByText('Still missing: Bio, Research area, Expertise, Profile photo and 2 more.')).toBeVisible();
  await expect(app.getByRole('link', { name: 'Complete profile' })).toHaveAttribute('href', '/onboarding?next=/profile');

  completeProfile(db);
  await app.reload();
  await expect(app.getByRole('heading', { name: 'Test Me' })).toBeVisible();
  await expect(app.getByText('Profile Completeness')).toHaveCount(0);
});

test('the profile\'s left column stays in view while the posts scroll', async ({ app, context, db }) => {
  await signIn(context, db);
  for (let p = 1; p <= 8; p++) {
    db.tables.contents.push({ ...db.tables.contents[0], id: uid(9400 + p), title: `Long post ${p}`, user_id: db.U, created_at: db.iso(70000 + p) });
  }
  await app.setViewportSize({ width: 1280, height: 800 });
  await app.goto('/profile');
  await expect(app.getByRole('tabpanel', { name: 'Posts' }).getByRole('article').first()).toBeVisible();
  const skills = app.getByRole('heading', { name: 'Skills & Expertise' });
  await app.evaluate(() => window.scrollTo(0, 2400));
  await expect.poll(() => app.evaluate(() => window.scrollY)).toBeGreaterThan(2000);
  const box = await skills.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(800);
});

test('someone without posts is asked to write the first one', async ({ app, context, db }) => {
  await signIn(context, db);
  db.tables.contents = db.tables.contents.filter((c) => c.user_id !== db.U);
  await app.goto('/profile');
  await expect(app.getByRole('heading', { name: 'No posts yet' })).toBeVisible();
  await expect(app.getByRole('link', { name: 'Write your first post' })).toHaveAttribute('href', '/feed?compose=1');
});

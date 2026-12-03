// 3 Dec 2026: one font for the whole app. Every text on every page is set in
// Newsreader (the post headline's font), and no other font file is loaded.
import { expect, signIn, test } from './helpers.mjs';
import { uid } from './fake-supabase.mjs';

// The first font of each text's font list, for every element with text or a
// form control, plus the fonts the page actually downloaded.
const fontsOnPage = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const other = new Set();
    for (const element of document.querySelectorAll('body *')) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME'].includes(element.tagName)) continue;
      const control = ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(element.tagName);
      const ownText = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      if (!control && !ownText) continue;
      const first = getComputedStyle(element).fontFamily.split(',')[0].trim().replace(/["']/g, '');
      if (!/newsreader/i.test(first)) other.add(`${element.tagName.toLowerCase()}: ${first}`);
    }
    const loaded = [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replace(/["']/g, ''));
    return { other: [...other], loaded };
  });

async function expectOneFont(page, path) {
  const { other, loaded } = await fontsOnPage(page);
  expect(other, `${path}: text in another font`).toEqual([]);
  expect(loaded.length, `${path}: the font was downloaded`).toBeGreaterThan(0);
  expect(loaded.filter((family) => !/newsreader/i.test(family)), `${path}: another font file`).toEqual([]);
}

test('pages without an account use only Newsreader', async ({ app }) => {
  for (const path of ['/', '/auth/login', '/auth/signup', '/auth/forgot-password', '/privacy', '/terms', `/scholar/${uid(2)}`, `/post/${uid(2001)}`, '/no-such-page']) {
    await app.goto(path);
    await expect(app.locator('h1').first()).toBeVisible();
    await expectOneFont(app, path);
  }
});

test('every page of a signed-in member uses only Newsreader', async ({ app, context, db }) => {
  test.setTimeout(120_000);
  db.admins.add(db.U);
  await signIn(context, db);
  for (const path of ['/feed', '/discover', '/search', '/researchers', `/researchers/${uid(2)}`, '/network', '/requests', '/messages', '/notifications', '/profile', '/workspace', '/mentorship', '/recommendations', '/topic?tag=nlp', '/onboarding', '/admin']) {
    await app.goto(path);
    await expect(app.locator('h1').first()).toBeAttached();
    await app.waitForTimeout(300);
    await expectOneFont(app, path);
  }
  // The assistant's panel too.
  await app.goto('/feed');
  await app.getByRole('button', { name: 'Open the assistant' }).click();
  await expect(app.getByText('How can I help?')).toBeVisible();
  await expectOneFont(app, 'assistant panel');
});

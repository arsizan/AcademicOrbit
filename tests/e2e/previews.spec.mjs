import { deflateSync } from 'node:zlib';
import { zipSync } from 'fflate';
import { expect, signIn, test, waitForRpc } from './helpers.mjs';
import { SUPABASE_URL, uid } from './fake-supabase.mjs';

/*
 * 3 Dec 2026: preview pictures made from a post's files (lib/posts/
 * filePreviews.ts), like the page previews on ResearchGate: the first pages
 * of a PDF, the pictures inside a Word file. They are made in the browser of
 * the person who posts, saved next to the post's files and shown on the post.
 * A restricted full paper is never used, and a post with a picture of its own
 * gets none.
 */

test.beforeEach(async ({ context, db }) => {
  await signIn(context, db);
});

// ── Small real files, made here ────────────────────────────────────────────

/** A PDF with one page per text (a title and a coloured box on each). */
function makePdf(texts) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${texts.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${texts.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  texts.forEach((text, i) => {
    const stream = `BT /F1 30 Tf 72 690 Td (${text}) Tj ET 0.15 0.35 0.75 rg 72 300 468 300 re f`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A plain PNG of one colour. */
function makePng(width, height, [r, g, b]) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x++) raw.set([r, g, b], row + 1 + x * 3);
  }
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A Word file with two figures and a small logo (left out: too small). */
function makeDocx() {
  return Buffer.from(
    zipSync({
      '[Content_Types].xml': new TextEncoder().encode('<?xml version="1.0"?><Types/>'),
      'word/document.xml': new TextEncoder().encode('<?xml version="1.0"?><document/>'),
      'word/media/image1.png': makePng(60, 40, [200, 30, 30]),
      'word/media/image2.png': makePng(640, 400, [30, 120, 200]),
      'word/media/image10.png': makePng(500, 500, [40, 160, 90]),
    }),
  );
}

async function openComposer(app, title) {
  await app.goto('/feed');
  await app.getByRole('button', { name: 'Create new post' }).click();
  const editor = app.getByRole('dialog', { name: 'Create post' });
  await editor.getByLabel('Title', { exact: true }).fill(title);
  await editor.getByLabel('Post text', { exact: true }).fill('What we found, in short.');
  return editor;
}

const previewUploads = (db) => db.writes.filter((w) => w.kind === 'upload' && /\/preview-/.test(w.path));

// ── Tests ──────────────────────────────────────────────────────────────────

test('a PDF gives its first pages as preview pictures on the post', async ({ app, db }) => {
  const editor = await openComposer(app, 'Pages from a PDF');
  await editor.getByLabel('Attach files').setInputFiles({
    name: 'paper.pdf',
    mimeType: 'application/pdf',
    buffer: makePdf(['First page', 'Second page']),
  });
  await editor.getByRole('button', { name: 'Publish Post' }).click();

  const [call] = await waitForRpc(db, 'create_post');
  const postId = call.args.p_id;

  // Two pages, saved as pictures in the post's own folder, one row each.
  await expect.poll(() => db.tables.paper_extracted_images.length, { timeout: 20_000 }).toBe(2);
  const rows = db.tables.paper_extracted_images;
  const attachment = db.tables.content_attachments.find((a) => a.content_id === postId);
  for (const [index, row] of rows.entries()) {
    expect(row).toMatchObject({ content_id: postId, attachment_id: attachment.id, page_number: index + 1, image_order: index + 1 });
    expect(row.storage_path).toMatch(new RegExp(`^uploads/${db.U}/${postId}/preview-\\d+-${index + 1}\\.(webp|jpg)$`));
    expect(row.image_url).toBe(`${SUPABASE_URL}/storage/v1/object/public/content-files/${row.storage_path}`);
  }
  expect(previewUploads(db).map((w) => w.bucket)).toEqual(['content-files', 'content-files']);
  // Real pictures, not empty files.
  for (const row of rows) {
    expect(db.storage.find((o) => o.path === row.storage_path).size).toBeGreaterThan(1500);
  }

  // The editor closed and the post shows the pages.
  await expect(editor).toBeHidden();
  const post = app.getByRole('article', { name: 'Pages from a PDF', exact: true });
  await expect(post.getByRole('img', { name: 'Page 1 of paper.pdf' })).toBeVisible();
  await expect(post.getByRole('img', { name: 'Page 2 of paper.pdf' })).toBeVisible();
  await expect(post.getByText('Preview from paper.pdf')).toBeVisible();

  // A click opens them large.
  await post.getByRole('button', { name: 'Page 2 of paper.pdf' }).click();
  await expect(app.getByText('2 of 2')).toBeVisible();
  await app.keyboard.press('Escape');
});

test('a Word file gives the pictures inside it, without small logos', async ({ app, db }) => {
  const editor = await openComposer(app, 'Figures from a Word file');
  await editor.getByLabel('Attach files').setInputFiles({
    name: 'report.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: makeDocx(),
  });
  await editor.getByRole('button', { name: 'Publish Post' }).click();

  await expect.poll(() => db.tables.paper_extracted_images.length, { timeout: 20_000 }).toBe(2);
  expect(db.tables.paper_extracted_images.map((row) => row.page_number)).toEqual([null, null]);

  const post = app.getByRole('article', { name: 'Figures from a Word file', exact: true });
  await expect(post.getByRole('img', { name: 'Picture 1 from report.docx' })).toBeVisible();
  await expect(post.getByRole('img', { name: 'Picture 2 from report.docx' })).toBeVisible();
  await expect(post.getByRole('img', { name: /Picture 3/ })).toHaveCount(0);
});

test('a post with a picture of its own gets no previews', async ({ app, db }) => {
  const editor = await openComposer(app, 'With my own figure');
  await editor.getByLabel('Attach files').setInputFiles([
    { name: 'figure.png', mimeType: 'image/png', buffer: makePng(400, 300, [10, 10, 10]) },
    { name: 'paper.pdf', mimeType: 'application/pdf', buffer: makePdf(['A page']) },
  ]);
  await editor.getByRole('button', { name: 'Publish Post' }).click();

  await waitForRpc(db, 'create_post');
  await expect(app.getByRole('article', { name: 'With my own figure', exact: true })).toBeVisible();
  expect(previewUploads(db)).toHaveLength(0);
  expect(db.tables.paper_extracted_images).toHaveLength(0);
});

test('a restricted full paper is never made into previews', async ({ app, db }) => {
  await app.goto('/feed');
  await app.getByRole('button', { name: 'Create new post' }).click();
  const editor = app.getByRole('dialog', { name: 'Create post' });
  await editor.getByLabel('What are you sharing?').selectOption('preprint');
  await editor.getByLabel('Title', { exact: true }).fill('A paper on request');
  await editor.getByLabel('Abstract', { exact: true }).fill('The abstract that everyone can read.');
  await editor.getByLabel('Full paper access').selectOption('request_required');
  await editor.getByLabel('Choose the full paper file').setInputFiles({
    name: 'full-paper.pdf',
    mimeType: 'application/pdf',
    buffer: makePdf(['Secret results']),
  });
  await editor.getByRole('button', { name: 'Publish Post' }).click();

  const [call] = await waitForRpc(db, 'create_post');
  expect(call.args.p_attachments[0]).toMatchObject({ bucket_name: 'restricted-papers', file_role: 'full_paper' });
  await expect(app.getByRole('article', { name: 'A paper on request', exact: true })).toBeVisible();
  expect(previewUploads(db)).toHaveLength(0);
  expect(db.tables.paper_extracted_images).toHaveLength(0);
});

test('the author makes previews for an older post, and can take them off again', async ({ app, db }) => {
  // One of the test user's posts, with a public PDF made before previews existed.
  const post = db.tables.contents.find((c) => c.user_id === db.U);
  const path = `uploads/${db.U}/${post.id}/1-old-paper.pdf`;
  db.tables.content_attachments.push({
    id: uid(9100), content_id: post.id, file_url: `${SUPABASE_URL}/storage/v1/object/public/content-files/${path}`,
    storage_path: path, bucket_name: 'content-files', access_level: 'public', file_role: 'attachment',
    original_name: 'old-paper.pdf', mime_type: 'application/pdf', file_ext: 'pdf', attachment_type: 'pdf',
    file_size: 2048, is_full_paper: false, is_preview_file: true, created_at: db.iso(1),
  });
  db.publicFiles[`content-files/${path}`] = { body: makePdf(['Older work']), type: 'application/pdf' };

  await app.goto('/feed');
  const card = app.getByRole('article', { name: post.title, exact: true });
  await card.getByRole('button', { name: 'Post options' }).click();
  await card.getByRole('menuitem', { name: 'Make preview pictures' }).click();

  await expect(card.getByRole('img', { name: 'Page 1 of old-paper.pdf' })).toBeVisible({ timeout: 20_000 });
  expect(db.tables.paper_extracted_images).toHaveLength(1);
  expect(db.tables.paper_extracted_images[0]).toMatchObject({ content_id: post.id, attachment_id: uid(9100), page_number: 1 });
  const saved = db.tables.paper_extracted_images[0].storage_path;
  expect(db.storage.some((o) => o.path === saved)).toBe(true);

  // Other people's posts have no such item.
  const other = app.getByRole('article', { name: db.tables.contents.find((c) => c.user_id !== db.U).title, exact: true });
  await other.getByRole('button', { name: 'Post options' }).click();
  await expect(other.getByRole('menuitem', { name: /preview pictures/ })).toHaveCount(0);
  await app.keyboard.press('Escape');

  // Taking them off removes the rows and the stored pictures.
  await card.getByRole('button', { name: 'Post options' }).click();
  await card.getByRole('menuitem', { name: 'Remove preview pictures' }).click();
  await app.getByRole('alertdialog').getByRole('button', { name: 'Remove pictures' }).click();
  await expect(app.getByText('The preview pictures were removed.')).toBeVisible();
  await expect(card.getByRole('img', { name: 'Page 1 of old-paper.pdf' })).toHaveCount(0);
  expect(db.tables.paper_extracted_images).toHaveLength(0);
  expect(db.storage.some((o) => o.path === saved)).toBe(false);
});

test('pictures that are not in the site storage are not shown', async ({ app, db }) => {
  const post = db.tables.contents[0];
  db.tables.paper_extracted_images.push(
    { id: uid(9200), content_id: post.id, attachment_id: null, image_url: 'https://example.com/tracker.png', storage_path: 'x', page_number: 1, image_order: 1 },
  );
  await app.goto('/feed');
  const card = app.getByRole('article', { name: post.title, exact: true });
  await expect(card).toBeVisible();
  await expect(card.getByRole('img', { name: /Page 1/ })).toHaveCount(0);
});

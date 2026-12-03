// 2 Dec 2026: a stand-in for Google's Gemini API in the browser tests.
//
// tests/e2e/serve.mjs loads this file into the Next.js server (NODE_OPTIONS
// --import). It answers the server's calls to generativelanguage.googleapis.com
// and passes every other request through. Each call is written to the file in
// E2E_GEMINI_LOG (one JSON line: which step, the prompt, the member's message,
// the temperature), so tests/e2e/assistant.spec.mjs can check exactly what
// would have been sent to Google.
//
// The answers depend on words in the question:
//   ROUTERFAIL   the routing call fails (HTTP 500)
//   HELPFAIL     the help call fails (HTTP 500)
//   LEAKTEST     the help answer contains a key, a token, an email address and
//                a phone number, which must never reach the browser
//   "tell me a fact"  routed as general knowledge, with the same kind of text
// Questions about the site (workspace, message, profile, ...) are routed as
// product_help; anything else as research (which the tests avoid: it would
// search the real OpenAlex).
import { appendFileSync } from 'node:fs';
// 3 Dec 2026: the made-up key, token, email and phone are built at run time
// (fake-secrets.mjs), so no file holds anything shaped like a real secret.
import { FAKE_EMAIL, FAKE_GOOGLE_KEY, FAKE_PHONE, FAKE_TOKEN } from './fake-secrets.mjs';

const HOST = 'generativelanguage.googleapis.com';
const LOG = process.env.E2E_GEMINI_LOG;
const realFetch = globalThis.fetch;

const LEAKY =
  `Your key is ${FAKE_GOOGLE_KEY} and the token ${FAKE_TOKEN}. ` +
  `Write to ${FAKE_EMAIL} or call ${FAKE_PHONE}. For help write to help@academicorbit.test.`;

const PLATFORM = /workspace|message|password|delete|profile|orcid|teammate|request|kivabe|কিভাবে|email|LEAKTEST|HELPFAIL|ROUTERFAIL/i;

function answerFor(step, question) {
  if (step === 'router') {
    if (question.includes('ROUTERFAIL')) return { status: 500 };
    if (/^tell me a fact/i.test(question)) {
      return { intent: 'general_knowledge', search_query: '', reply: LEAKY, related_queries: ['history of science'] };
    }
    if (PLATFORM.test(question)) {
      return { intent: 'product_help', search_query: '', reply: 'Backup help reply.', related_queries: [] };
    }
    return { intent: 'research', search_query: question, reply: '', related_queries: [] };
  }

  if (step === 'help') {
    if (question.includes('HELPFAIL')) return { status: 500 };
    if (question.includes('LEAKTEST')) return { answer: LEAKY, links: ['messages'], follow_ups: [`Mail ${FAKE_EMAIL}?`, 'How do I pin a message?'] };
    return {
      answer:
        'No worries, this one is easy to miss.\n\n' +
        '1. Open **Workspaces** from your account menu.\n' +
        '2. In **Members**, choose the person and click **Add Member**.\n\n' +
        '- Only people you are connected with are listed.\n' +
        '- The workspace has to be **Shared**.',
      links: ['workspaces', 'not_a_page', 'workspaces'],
      follow_ups: ['How do I send a connection request?'],
    };
  }

  return { answer: 'No research answers in the tests.', kind: 'unclear', cited_papers: [], related_queries: [] };
}

function log(entry) {
  if (!LOG) return;
  try {
    appendFileSync(LOG, `${JSON.stringify(entry)}\n`);
  } catch {
    // A missing log only weakens the tests that read it.
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

globalThis.fetch = async function fakeGeminiFetch(input, init) {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.includes(HOST)) return realFetch(input, init);

  const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
  const system = (body.systemInstruction?.parts || []).map((part) => part.text || '').join('');
  const user = (body.contents?.[0]?.parts || []).map((part) => part.text || '').join('');
  const fields = Object.keys(body.generationConfig?.responseSchema?.properties || {});
  const step = fields.includes('intent') ? 'router' : fields.includes('links') ? 'help' : 'research';
  const question = (user.match(/<question>\n?([\s\S]*?)\n?<\/question>/) || [null, user])[1].trim();

  log({ step, question, system, user, temperature: body.generationConfig?.temperature, streamed: url.includes(':streamGenerateContent') });

  const reply = answerFor(step, question);
  if (reply.status) {
    return new Response(JSON.stringify({ error: { status: 'INTERNAL' } }), { status: reply.status, headers: { 'content-type': 'application/json' } });
  }

  const text = JSON.stringify(reply);

  if (!url.includes(':streamGenerateContent')) {
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  // Streamed in small pieces, as Gemini does, so the partial answers (and
  // their redaction) are exercised.
  const pieces = [];
  for (let at = 0; at < text.length; at += 24) pieces.push(text.slice(at, at + 24));
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      for (const [index, piece] of pieces.entries()) {
        const chunk = { candidates: [{ content: { parts: [{ text: piece }] }, ...(index === pieces.length - 1 ? { finishReason: 'STOP' } : {}) }] };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\r\n\r\n`));
        await sleep(5);
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
};

// The part of Supabase the Next.js server itself talks to during the tests:
// proxy.ts checks the session (GET /auth/v1/user, or itself against the
// published key for ES256 sessions) and may refresh it (POST /auth/v1/token);
// instrumentation.ts reports server errors (POST /rest/v1/rpc/report_error).
// The browser's requests to the same address are answered inside Playwright
// by fake-supabase.mjs instead.
import { createServer } from 'node:http';
import { SUPABASE_URL, sessionFor, uid, userFromToken } from './fake-supabase.mjs';
import { PUBLIC_JWK } from './jwt-keys.mjs';

// What the tests can ask afterwards (GET /test/stats): who was checked with a
// call to Supabase Auth, and which server errors were reported.
const userChecks = {};
const serverErrors = [];
let jwksStatus = 200;

const { port, hostname } = new URL(SUPABASE_URL);

// 2 Dec 2026: the public pages. /scholar/[id], /post/[id] and /sitemap.xml are
// made by the Next.js server, which asks the database as a visitor. These are
// the answers of public_profile(), public_post() and public_sitemap() for one
// public member (Researcher 2) and two of her posts; anything else is null.
const PUBLIC_MEMBER = uid(2);
const PUBLIC_POST = uid(2001);
const ABSTRACT_POST = uid(2002);
const PUBLIC_PROFILE = {
  id: PUBLIC_MEMBER, full_name: 'Researcher 2', department: 'CSE', user_role: 'faculty', academic_level: null,
  current_position: 'Lecturer', company_or_institution: 'Pabna University of Science and Technology',
  research_area: 'Natural language processing', bio: 'Works on language technology for Bangla.',
  skills: 'AI, Machine Learning', interests: 'NLP, Speech', expertise: null, mentorship_available: true,
  profile_pic_url: null, cover_photo_url: null, orcid_id: '0000-0002-1825-0097',
  google_scholar_url: 'https://scholar.google.com/citations?user=abc', researchgate_url: null,
  // Members write their own links: only http(s) ones may be shown.
  personal_website_url: 'javascript:alert(1)',
  publication_count: 12, citation_count: 340, h_index: 7, updated_at: '2026-11-20T10:00:00Z', post_count: 2,
  posts: [
    { id: PUBLIC_POST, title: 'Bangla speech corpus', post_type: 'dataset', abstract: null, excerpt: 'Ten hours of read speech.', keywords: 'speech, bangla', created_at: '2026-11-19T10:00:00Z' },
    { id: ABSTRACT_POST, title: 'A preprint on tokenizers', post_type: 'preprint', abstract: 'We compare tokenizers.', excerpt: null, keywords: null, created_at: '2026-11-18T10:00:00Z' },
  ],
};
const author = { id: PUBLIC_MEMBER, full_name: 'Researcher 2', department: 'CSE', current_position: 'Lecturer', company_or_institution: 'Pabna University of Science and Technology', profile_pic_url: null };
const PUBLIC_POSTS = {
  [PUBLIC_POST]: {
    id: PUBLIC_POST, title: 'Bangla speech corpus', post_type: 'dataset', content_category: 'dataset', abstract: null,
    content: 'Ten hours of read speech.\nFree for research.', abstract_only: false, keywords: 'speech, bangla', doi: '10.1234/abcd.5678',
    publisher_name: null, publication_date: null, created_at: '2026-11-19T10:00:00Z', updated_at: '2026-11-19T10:00:00Z', author,
    co_authors: [{ name: 'Prof. Outside', id: null }], hidden_co_authors: 1, comment_count: 2, file_count: 1,
  },
  [ABSTRACT_POST]: {
    id: ABSTRACT_POST, title: 'A preprint on tokenizers', post_type: 'preprint', content_category: 'research_paper', abstract: 'We compare tokenizers.',
    content: null, abstract_only: true, keywords: null, doi: null, publisher_name: null, publication_date: null,
    created_at: '2026-11-18T10:00:00Z', updated_at: '2026-11-18T10:00:00Z', author, co_authors: [], hidden_co_authors: 0, comment_count: 0, file_count: 0,
  },
};
const publicAnswer = (fn, args) => {
  if (fn === 'public_profile') return args.p_id === PUBLIC_MEMBER ? PUBLIC_PROFILE : null;
  if (fn === 'public_post') return PUBLIC_POSTS[args.p_id] ?? null;
  return [
    { kind: 'profile', id: PUBLIC_MEMBER, updated_at: '2026-11-20T10:00:00Z' },
    { kind: 'post', id: PUBLIC_POST, updated_at: '2026-11-19T10:00:00Z' },
    { kind: 'post', id: ABSTRACT_POST, updated_at: '2026-11-18T10:00:00Z' },
  ];
};

// Errors carry their code twice, as Supabase Auth sends them to clients that
// do not ask for a newer API version ("error_code" is what supabase-js reads).
const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  const withCode = body && status >= 400 && typeof body.code === 'string' && !body.error_code ? { ...body, error_code: body.code } : body;
  res.end(withCode === undefined ? '' : JSON.stringify(withCode));
};

createServer((req, res) => {
  const url = new URL(req.url, SUPABASE_URL);
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => {
    if (url.pathname === '/health') return send(res, 200, { ok: true });
    if (url.pathname === '/test/stats') return send(res, 200, { userChecks, serverErrors });

    // 2 Dec 2026: the public pages (above)
    const publicFn = url.pathname.match(/^\/rest\/v1\/rpc\/(public_profile|public_post|public_sitemap)$/);
    if (publicFn) {
      let args = {};
      try { args = JSON.parse(raw || '{}'); } catch { /* empty */ }
      return send(res, 200, publicAnswer(publicFn[1], args));
    }

    if (url.pathname === '/rest/v1/rpc/report_error') {
      try { serverErrors.push(JSON.parse(raw || '{}')); } catch { /* ignore */ }
      return send(res, 204);
    }

    if (url.pathname === '/auth/v1/user') {
      const user = userFromToken((req.headers.authorization || '').replace(/^Bearer /i, ''));
      if (user) userChecks[user.id] = (userChecks[user.id] || 0) + 1;
      if (!user) return send(res, 401, { code: 'bad_jwt', message: 'invalid JWT' });
      return send(res, 200, { id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email, app_metadata: { provider: 'email' }, user_metadata: {} });
    }

    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch { /* empty */ }
      // Supabase under load: a rate limit, or no answer for a long time.
      if (body.refresh_token === 'rate-limited') return send(res, 429, { code: 'over_request_rate_limit', message: 'Request rate limit reached' });
      if (body.refresh_token === 'slow') {
        return setTimeout(() => {
          if (!res.destroyed && !res.writableEnded) send(res, 503, { message: 'upstream timeout' });
        }, 15000);
      }
      const sub = String(body.refresh_token || '').replace('fake-refresh:', '');
      if (!/^[0-9a-f-]{36}$/.test(sub)) return send(res, 400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' });
      return send(res, 200, sessionFor(sub, 'me@test.dev'));
    }

    // The project's published signing key (asymmetric JWT signing keys, Phase 5).
    // POST /test/jwks-status sets another answer (a firewall in the way, say).
    if (url.pathname === '/test/jwks-status') {
      jwksStatus = Number(raw) || 200;
      return send(res, 200, { jwksStatus });
    }
    if (url.pathname === '/auth/v1/.well-known/jwks.json') {
      if (jwksStatus !== 200) return send(res, jwksStatus, { message: 'blocked' });
      return send(res, 200, { keys: [PUBLIC_JWK] });
    }
    if (url.pathname === '/auth/v1/logout') return send(res, 204);
    return send(res, 404, { message: 'not found' });
  });
}).listen(Number(port), hostname, () => {
  console.log(`fake Supabase auth for the Next.js server on ${SUPABASE_URL}`);
});

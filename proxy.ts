// Sign-in check before every page (Next.js proxy, runs on the server).
// Signed-out visitors who open a private page are sent to /auth/login?next=<page>.
// Public pages (landing, auth pages, privacy, terms, public posts and profiles) are let through.

import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Pages anyone can open without signing in. */
const PUBLIC_PAGES = new Set([
  "/",
  "/auth/login",
  "/auth/signup",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/privacy",
  "/terms",
]);

/** True for a public page or any page under /auth/, /post/ or /scholar/. Called by proxy() below. */
function isPublicPage(pathname: string) {
  return (
    PUBLIC_PAGES.has(pathname) ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/scholar/") ||
    pathname.startsWith("/post/")
  );
}

/** Time limit for one call to Supabase Auth. */
const AUTH_FETCH_TIMEOUT_MS = 3000;
/** Time limit for the whole sign-in check, so a slow Auth server never blocks a page. */
const AUTH_CHECK_DEADLINE_MS = 4000;

/** A fetch() that gives up at the deadline. Passed to the Supabase client inside proxy(). */
function fetchUntil(deadline: number): typeof fetch {
  return (input, init) => {
    const left = deadline - Date.now();
    if (left <= 0) {
      return Promise.resolve(
        new Response(JSON.stringify({ code: "request_timeout", message: "The sign-in check took too long." }), {
          status: 408,
          headers: { "content-type": "application/json" },
        }),
      );
    }
    const timeout = AbortSignal.timeout(Math.min(AUTH_FETCH_TIMEOUT_MS, left));
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return fetch(input, { ...init, signal });
  };
}

/** Supabase error codes that really mean "signed out" (bad, expired or revoked session). */
const SESSION_OVER_CODES = new Set([
  "bad_jwt",
  "invalid_jwt",
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_not_found",
  "user_banned",
]);

/**
 * True when the Supabase error says the session has ended. Any other error (slow server, rate limit)
 * keeps the visitor signed in. Called by proxy() with the result of supabase.auth.getUser().
 */
function sessionIsOver(error: { name?: string; code?: string } | null) {
  if (!error) return false;
  if (error.name === "AuthInvalidJwtError" || error.name === "AuthSessionMissingError") return true;
  return typeof error.code === "string" && SESSION_OVER_CODES.has(error.code);
}

/** A cookie the Supabase client wants to set or refresh on the response. */
type CookieChange = { name: string; value: string; options: CookieOptions };

/**
 * Runs for every page request (Next.js passes the request). Reads the session cookie with Supabase,
 * refreshes it when needed, and redirects signed-out visitors of private pages to the login page.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key || isPublicPage(pathname)) return NextResponse.next();

  const hasSessionCookie = request.cookies
    .getAll()
    .some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"));

  let signedIn: boolean | null = false;

  const changes: CookieChange[] = [];
  let cacheHeaders: Record<string, string> = {};

  if (hasSessionCookie) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          changes.push(...cookiesToSet);
          cacheHeaders = { ...cacheHeaders, ...(headers ?? {}) };
        },
      },
      global: { fetch: fetchUntil(Date.now() + AUTH_CHECK_DEADLINE_MS) },
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        supabase.auth.getClaims(),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), AUTH_CHECK_DEADLINE_MS);
        }),
      ]);

      if (!result) {
        signedIn = null;
      } else if (result.data?.claims?.sub) {
        signedIn = true;
      } else if (!result.error || sessionIsOver(result.error)) {
        signedIn = false;
      } else {
        signedIn = null;
      }
    } catch (error) {
      signedIn = typeof DOMException !== "undefined" && error instanceof DOMException ? null : false;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Copies the refreshed session cookies and no-cache headers onto the response that proxy() returns. */
  const withChanges = (response: NextResponse) => {
    changes.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
    Object.entries(cacheHeaders).forEach(([header, value]) => response.headers.set(header, value));
    return response;
  };

  if (signedIn === true) {
    return withChanges(changes.length ? NextResponse.next({ request }) : NextResponse.next());
  }

  if (signedIn === false) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/auth/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return withChanges(NextResponse.redirect(loginUrl));
  }

  return NextResponse.next();
}

/** Which paths proxy() runs on: every page, but not /api, Next.js files or files with an extension. */
export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)",
  ],
};

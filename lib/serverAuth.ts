// Sign-in check and rate limits for our API routes (/api/research, /api/assistant). The browser sends its
// access token in the Authorization header; another website cannot make a browser send that header.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Supabase project address. */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
/** Supabase public key (the secret key is never used here). */
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** The signed-in caller: id, email and token. */
export type AuthedUser = { id: string; email: string | null; accessToken: string };

/** Reads "Authorization: Bearer <token>" and asks Supabase whose it is; null when missing or invalid. */
export async function getUserFromRequest(
  request: Request,
): Promise<AuthedUser | null> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;

  const header = request.headers.get("authorization") || "";
  const token = header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : "";

  if (!token) return null;

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;

  return { id: data.user.id, email: data.user.email ?? null, accessToken: token };
}

/** A Supabase client that acts as that member, so Row Level Security works exactly as in their browser. */
export function createUserScopedClient(accessToken: string): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error("Supabase environment variables are not set");
  }

  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/** Rate limits count the last hour. */
const WINDOW_MS = 60 * 60 * 1000;
/** Request times per member and feature (server memory; it resets when the server restarts). */
const hits = new Map<string, number[]>();

/** Requests per hour: search (All tab) 20, assistant 15, other result tabs 60, suggestions 600. */
const LIMITS: Record<string, number> = {
  search: 20,
  assistant: 15,
  category: 60,
  suggest: 600,
};

/** Counts one request of userId for bucket. allowed = false when over the limit (with when it resets). */
export function checkRateLimit(
  userId: string,
  bucket: keyof typeof LIMITS | string = "search",
): {
  allowed: boolean;
  remaining: number;
  resetsInSeconds: number;
} {
  const now = Date.now();
  const key = `${bucket}:${userId}`;
  const max = LIMITS[bucket] ?? 20;
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);

  if (recent.length >= max) {
    const oldest = Math.min(...recent);
    return {
      allowed: false,
      remaining: 0,
      resetsInSeconds: Math.ceil((WINDOW_MS - (now - oldest)) / 1000),
    };
  }

  recent.push(now);
  hits.set(key, recent);

  if (hits.size > 5000) {
    for (const [entry, times] of hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(entry);
    }
  }

  return {
    allowed: true,
    remaining: max - recent.length,
    resetsInSeconds: Math.ceil(WINDOW_MS / 1000),
  };
}

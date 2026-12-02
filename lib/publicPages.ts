import { cache } from "react";
import { createClient } from "@supabase/supabase-js";

/*
 * 2 Dec 2026: the public pages (/scholar/[id] and /post/[id]) and the
 * sitemap read their data here, as a visitor without an account. The database
 * hands out only what may be public (public_profile, public_post and
 * public_sitemap in supabase/migrations/20261116000000_public_pages.sql).
 */

export type PublicPostSummary = {
  id: string;
  title: string | null;
  post_type: string | null;
  abstract: string | null;
  excerpt: string | null;
  keywords: string | null;
  created_at: string | null;
};

export type PublicProfile = {
  id: string;
  full_name: string;
  department: string | null;
  user_role: string | null;
  academic_level: string | null;
  current_position: string | null;
  company_or_institution: string | null;
  research_area: string | null;
  bio: string | null;
  skills: string | null;
  interests: string | null;
  expertise: string | null;
  mentorship_available: boolean;
  profile_pic_url: string | null;
  cover_photo_url: string | null;
  orcid_id: string | null;
  google_scholar_url: string | null;
  researchgate_url: string | null;
  personal_website_url: string | null;
  publication_count: number | null;
  citation_count: number | null;
  h_index: number | null;
  updated_at: string | null;
  post_count: number;
  posts: PublicPostSummary[];
};

export type PublicPost = {
  id: string;
  title: string | null;
  post_type: string | null;
  content_category: string | null;
  abstract: string | null;
  /** Null when the post is "abstract only". */
  content: string | null;
  abstract_only: boolean;
  keywords: string | null;
  doi: string | null;
  publisher_name: string | null;
  publication_date: string | null;
  created_at: string | null;
  updated_at: string | null;
  author: {
    id: string;
    full_name: string;
    department: string | null;
    current_position: string | null;
    company_or_institution: string | null;
    profile_pic_url: string | null;
  };
  co_authors: { name: string; id: string | null }[];
  hidden_co_authors: number;
  comment_count: number;
  file_count: number;
};

export type SitemapPage = { kind: "profile" | "post"; id: string; updated_at: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string) {
  return UUID.test(value);
}

function visitorClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// The function does not exist yet: the SQL file has not been run. The pages
// then answer "not found" instead of failing.
function missingFunction(error: { code?: string } | null) {
  return error?.code === "PGRST202" || error?.code === "42883";
}

async function callPublic<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const client = visitorClient();
  if (!client) return null;
  const { data, error } = await client.rpc(fn, args);
  if (error) {
    if (missingFunction(error)) return null;
    // A real failure (the database cannot be reached): the error page, not a
    // "not found" that would make search engines drop the page.
    throw new Error(`${fn} failed: ${error.message}`);
  }
  return (data ?? null) as T | null;
}

/** A member's public page, or null when it is not public. One call per request. */
export const getPublicProfile = cache(async (id: string) => {
  if (!isUuid(id)) return null;
  return callPublic<PublicProfile>("public_profile", { p_id: id });
});

/** One public post, or null when it is not public. One call per request. */
export const getPublicPost = cache(async (id: string) => {
  if (!isUuid(id)) return null;
  return callPublic<PublicPost>("public_post", { p_id: id });
});

/** Every public page, newest first; empty when the list cannot be read. */
export async function getSitemapPages(): Promise<SitemapPage[]> {
  try {
    return (await callPublic<SitemapPage[]>("public_sitemap", { p_limit: 5000 })) ?? [];
  } catch {
    return [];
  }
}

/** "A short text…" for descriptions and previews. */
export function shorten(text: string | null | undefined, max: number) {
  const flat = (text || "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** "AI, ML; NLP" → ["AI", "ML", "NLP"] */
export function splitList(text: string | null | undefined) {
  return (text || "")
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 24);
}

/** Only http(s) links are shown (profiles are written by members). */
export function safeLink(url: string | null | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function formatDay(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

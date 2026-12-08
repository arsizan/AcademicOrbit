// SEO: /sitemap.xml — the public pages for search engines: landing, sign-up, login, legal pages,
// plus members' public profiles and public posts (lib/publicPages.ts).

import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { getSitemapPages } from "@/lib/publicPages";

/** Last-changed date given for the fixed pages. */
const UPDATED = new Date("2026-11-12");

/** Next.js rebuilds the sitemap at most once an hour. */
export const revalidate = 3600;

/** Next.js calls this to build /sitemap.xml. If the database cannot be reached, the fixed pages are still listed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixed: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: UPDATED, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE_URL}/auth/signup`, lastModified: UPDATED, changeFrequency: "yearly", priority: 0.6 },
    { url: `${SITE_URL}/auth/login`, lastModified: UPDATED, changeFrequency: "yearly", priority: 0.5 },
    { url: `${SITE_URL}/privacy`, lastModified: new Date("2026-11-16"), changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/terms`, lastModified: new Date("2026-11-16"), changeFrequency: "yearly", priority: 0.3 },
  ];

  const pages = await getSitemapPages();
  const members: MetadataRoute.Sitemap = pages.map((page) => ({
    url: `${SITE_URL}/${page.kind === "profile" ? "scholar" : "post"}/${page.id}`,
    lastModified: new Date(page.updated_at),
    changeFrequency: page.kind === "profile" ? "weekly" : "monthly",
    priority: page.kind === "profile" ? 0.7 : 0.8,
  }));

  return [...fixed, ...members];
}

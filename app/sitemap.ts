import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
// 2 Dec 2026: public pages
import { getSitemapPages } from "@/lib/publicPages";

// /sitemap.xml (audit RG-34): the pages anyone can open without an account.
// 12 Nov 2026: SEO (lastModified tells search engines when to look again)
const UPDATED = new Date("2026-11-12");

// 2 Dec 2026: members' public pages and public posts are listed too. The list
// is made again at most once an hour; if the database cannot be reached, the
// fixed pages are still listed.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixed: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: UPDATED, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE_URL}/auth/signup`, lastModified: UPDATED, changeFrequency: "yearly", priority: 0.6 },
    { url: `${SITE_URL}/auth/login`, lastModified: UPDATED, changeFrequency: "yearly", priority: 0.5 },
    // 2 Dec 2026: the policy and terms changed on 16 Nov (the public page)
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

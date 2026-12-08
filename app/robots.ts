// SEO: /robots.txt — lets search engines crawl the site, except /api/. Points them to the sitemap.

import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Next.js calls this to build /robots.txt. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: "/api/",
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

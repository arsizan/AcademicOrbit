// Site name, address and page metadata.

import type { Metadata } from "next";

/** The site's name. */
export const SITE_NAME = "AcademicOrbit";

/** Public address: https://www.academicorbit.com (or NEXT_PUBLIC_SITE_URL), without a trailing /. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://www.academicorbit.com"
).replace(/\/+$/, "");

/** Description for search engines and link previews (under 160 characters). */
export const SITE_DESCRIPTION =
  "Free research collaboration platform for students, faculty and alumni. Publish research, find collaborators and mentors, and search 250M published works.";

/** Metadata for a page behind the login: a title, and search engines are asked not to list it. */
export function privatePage(title: string, description?: string): Metadata {
  return {
    title,
    ...(description ? { description } : {}),
    robots: { index: false, follow: false },
  };
}

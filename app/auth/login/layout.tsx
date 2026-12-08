// Log in: page title and description for search engines.

import type { Metadata } from "next";

/** Tab title and description of the login page. */
export const metadata: Metadata = {
  title: "Log in",
  description: "Log in to AcademicOrbit to see your feed, messages and research requests.",
  alternates: { canonical: "/auth/login" },
};

/** Just shows the page (children). */
export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}

// Sign up: page title and description for search engines.

import type { Metadata } from "next";

/** Tab title and description of the sign-up page. */
export const metadata: Metadata = {
  title: "Sign up",
  description:
    "Create an AcademicOrbit account to publish research, find collaborators and mentors, and control who reads your full papers.",
  alternates: { canonical: "/auth/signup" },
};

/** Just shows the page (children). */
export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return children;
}

// Forgot password: page title (the page itself is a client component, so the title lives here).

import { privatePage } from "@/lib/site";

/** Tab title; privatePage() also tells search engines not to list it. */
export const metadata = privatePage("Forgot password");

/** Just shows the page (children). */
export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}

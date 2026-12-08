// Reset password: page title (hidden from search engines).

import { privatePage } from "@/lib/site";

/** Tab title of the reset-password page. */
export const metadata = privatePage("Reset password");

/** Just shows the page (children). */
export default function ResetPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}

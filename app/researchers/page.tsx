// Route /researchers.

import ResearchersClient from "./ResearchersClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Researchers");

/** Shows ResearchersClient. */
export default function ResearchersPage() {
  return <ResearchersClient />;
}
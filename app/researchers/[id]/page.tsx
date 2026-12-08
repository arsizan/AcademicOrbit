// Route /researchers/<id>.

import ResearcherDetailClient from "./ResearcherDetailClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Researcher");

/** Shows ResearcherDetailClient. */
export default function ResearcherDetailPage() {
  return <ResearcherDetailClient />;
}
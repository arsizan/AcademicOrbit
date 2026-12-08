// Route /recommendations.

import RecommendationsClient from "./RecommendationsClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Collaborator recommendations");

/** Shows RecommendationsClient. */
export default function RecommendationsPage() {
  return <RecommendationsClient />;
}
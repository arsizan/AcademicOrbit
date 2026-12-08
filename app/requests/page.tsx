// Route /requests.

import RequestsClient from "./RequestsClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Requests");

/** Shows RequestsClient. */
export default function RequestsPage() {
  return <RequestsClient />;
}
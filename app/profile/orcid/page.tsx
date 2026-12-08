// Route /profile/orcid (ORCID sends the browser back here).

import OrcidCallbackClient from "./OrcidCallbackClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Verify ORCID iD");

/** Shows OrcidCallbackClient. */
export default function OrcidCallbackPage() {
  return <OrcidCallbackClient />;
}

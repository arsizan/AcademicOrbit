// Route /mentorship.

import MentorshipClient from "./MentorshipClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Mentorship");

/** Shows MentorshipClient. */
export default function MentorshipPage() {
  return <MentorshipClient />;
}
// Route /topic.

import { Suspense } from "react";
import TopicClient from "./TopicClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Topic");

/** Shows TopicClient (inside Suspense because it reads the address). */
export default function TopicPage() {
  return (
    <Suspense fallback={null}>
      <TopicClient />
    </Suspense>
  );
}
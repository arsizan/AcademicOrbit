// Route /feed (the main page after login).

import { Suspense } from "react";
import AppSkeleton from "@/components/AppSkeleton";
import FeedClient from "./FeedClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Feed");

/** Shows FeedClient (inside Suspense because the feed reads ?post= and ?compose= from the address). */
export default function FeedPage() {
  return (
    <Suspense fallback={<AppSkeleton activePage="feed" variant="feed" />}>
      <FeedClient />
    </Suspense>
  );
}

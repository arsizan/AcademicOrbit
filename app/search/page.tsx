// Route /search.

import { Suspense } from "react";
import SearchClient from "./SearchClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Search");

/** Shows SearchClient (inside Suspense because it reads the address). */
export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-gray-100">
          <p className="text-lg text-gray-600">Loading search...</p>
        </main>
      }
    >
      <SearchClient />
    </Suspense>
  );
}
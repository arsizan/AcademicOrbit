// Route /messages (/messages?conversation=<id> opens that chat).

import { Suspense } from "react";
import MessagesClient from "./MessagesClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Messages");

/** Shows MessagesClient (inside Suspense because it reads ?conversation= from the address). */
export default function MessagesPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50 p-6 text-gray-700">
          Loading messages...
        </main>
      }
    >
      <MessagesClient />
    </Suspense>
  );
}
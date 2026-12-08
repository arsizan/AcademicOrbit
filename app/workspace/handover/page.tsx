// Route /workspace/handover?workspaceId=... (the Runbook's handover summary).

import { Suspense } from "react";
import HandoverClient from "./HandoverClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Handover summary");

/** Shows HandoverClient (inside Suspense because it reads ?workspaceId= from the address). */
export default function HandoverPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-background p-6 text-muted-foreground">
          Loading the handover summary…
        </main>
      }
    >
      <HandoverClient />
    </Suspense>
  );
}

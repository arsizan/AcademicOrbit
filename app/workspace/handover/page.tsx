import { Suspense } from "react";
import HandoverClient from "./HandoverClient";
import { privatePage } from "@/lib/site";

// 7 Dec 2026: Research Runbook: a workspace's handover summary, on one page
// to read, print or save as PDF (/workspace/handover?workspaceId=…).
export const metadata = privatePage("Handover summary");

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

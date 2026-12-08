// Route /workspace.

import { Suspense } from "react";
import WorkspaceClient from "./WorkspaceClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Workspace");

/** Shows WorkspaceClient (inside Suspense because it reads ?workspaceId= and ?tab= from the address). */
export default function WorkspacePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50 p-6 text-gray-700">
          Loading workspace...
        </main>
      }
    >
      <WorkspaceClient />
    </Suspense>
  );
}

"use client";

// Error page shown when any page crashes (Next.js error boundary). Never shows the raw error.

import { useEffect } from "react";
import { reportError } from "@/lib/errorReport";
import Link from "next/link";

/** Shown by Next.js instead of a crashed page. error = what was thrown, reset = Next.js's "try again". */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Sends the error to our error log (lib/errorReport) once when the page appears.
  useEffect(() => {
    reportError(error, { digest: error.digest });
    console.error("Unhandled application error:", error);
  }, [error]);

  return (
    // Error message with "Try again" and "Go to feed"
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-foreground">
          Something went wrong
        </h1>

        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          This page failed to load. The problem has been logged. Trying again
          often works — if it does not, head back to your feed.
        </p>

        {error.digest && (
          <p className="mt-4 rounded-xl bg-muted px-4 py-3 font-mono text-xs text-muted-foreground">
            Reference: {error.digest}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>

          <Link
            href="/feed"
            className="rounded-xl border border-border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
          >
            Back to feed
          </Link>
        </div>
      </div>
    </main>
  );
}

"use client";

// Sends errors nothing else caught (a failed click handler, a promise nobody waited for) to the error
// log (lib/errorReport.ts). Mounted once in app/layout.tsx. Errors while a page draws go to app/error.tsx.

import { useEffect } from "react";
import { reportError } from "@/lib/errorReport";

/** Draws nothing; only listens. */
export default function ErrorReporter() {
  // Listens to the browser's error and unhandledrejection events and reports them (reportError).
  useEffect(() => {
    const onError = (event: ErrorEvent) => reportError(event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => reportError(event.reason);

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}

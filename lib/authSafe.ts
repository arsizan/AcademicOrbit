// Safe "who is signed in?" for the pages. Parts of a page that ask at the same time share one answer,
// and the browser's short "auth lock" error is retried instead of treating the person as logged out.

import { isAuthApiError, isAuthSessionMissingError, type User } from "@supabase/supabase-js";
import { sessionReady, supabase } from "@/lib/supabase";

/** The answer being fetched now (shared by everyone asking at the same time). */
let currentUserPromise: Promise<User | null> | null = null;

/** Waits ms milliseconds. */
function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** True for the short "auth lock" error (two parts refreshing the session at once). Pages ignore it. */
export function isAuthLockError(error: unknown) {
  if (!error || typeof error !== "object") return false;

  const maybeError = error as {
    name?: string;
    message?: string;
    details?: string;
    hint?: string;
  };

  const text = `${maybeError.name || ""} ${maybeError.message || ""} ${
    maybeError.details || ""
  } ${maybeError.hint || ""}`.toLowerCase();

  return (
    text.includes("lock") ||
    text.includes("aborterror") ||
    text.includes("lock broken") ||
    text.includes("navigatorlock") ||
    text.includes("steal")
  );
}

/** Errors that mean "nobody is signed in" rather than "something went wrong". */
const SIGNED_OUT_CODES = new Set(["session_not_found", "user_not_found", "bad_jwt", "session_expired"]);

/** True when the error only means nobody is signed in. */
function isSignedOutError(error: unknown) {
  if (isAuthSessionMissingError(error)) return true;
  return isAuthApiError(error) && SIGNED_OUT_CODES.has(String(error.code ?? ""));
}

/** Asks Supabase for the signed-in user (null when nobody is). */
async function readCurrentUserOnce() {
  const { data, error } = await supabase.auth.getUser();

  if (error) {
    if (isSignedOutError(error)) return null;
    throw error;
  }

  return data.user ?? null;
}

/**
 * The signed-in user, or null. Waits for sessionReady (lib/supabase.ts), then retries an auth lock
 * after 0.6 s and 1 s. Called by every page when it opens.
 */
export async function getCurrentUserSafe() {
  if (currentUserPromise) {
    return currentUserPromise;
  }

  currentUserPromise = (async () => {
    await sessionReady;

    try {
      return await readCurrentUserOnce();
    } catch (error) {
      if (!isAuthLockError(error)) {
        throw error;
      }

      await wait(600);

      try {
        return await readCurrentUserOnce();
      } catch (retryError) {
        if (!isAuthLockError(retryError)) {
          throw retryError;
        }

        await wait(1000);
        return await readCurrentUserOnce();
      }
    } finally {
      window.setTimeout(() => {
        currentUserPromise = null;
      }, 100);
    }
  })();

  return currentUserPromise;
}
"use client";

// "Complete your profile" reminder on the Feed: completeness % and the missing fields, with a link to
// finish. The x hides it until the browser tab is closed (sessionStorage).

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { UserRoundPen, X } from "lucide-react";

/** Browser storage key that remembers the reminder was closed (this tab only). */
const CLOSED_KEY = "academicorbit.profile-reminder.closed";

/** Closed in this tab (shared by both copies on the page). */
let closedInMemory = false;
/** Copies of the reminder to tell when it is closed. */
const listeners = new Set<() => void>();
/** Lets React know when the reminder is closed. */
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}
/** True when the reminder was closed in this tab. */
function isClosed() {
  if (closedInMemory) return true;
  try {
    return window.sessionStorage.getItem(CLOSED_KEY) === "1";
  } catch {
    return false;
  }
}
/** On the server it is never closed. */
const notClosedOnServer = () => false;
/** x button: hides every copy until the tab is closed. */
function closeReminder() {
  closedInMemory = true;
  try {
    window.sessionStorage.setItem(CLOSED_KEY, "1");
  } catch {
  }
  listeners.forEach((onChange) => onChange());
}

/**
 * score / missing come from lib/profileCompletion (FeedClient). Hidden at 100% or when closed.
 * The link goes to /profile (only the photo is missing) or the setup form /onboarding.
 */
export default function ProfileReminder({
  score,
  missing,
  className = "",
}: {
  score: number;
  missing: string[];
  className?: string;
}) {
  const closed = useSyncExternalStore(subscribe, isClosed, notClosedOnServer);

  if (closed || score >= 100 || missing.length === 0) return null;

  const onlyPhoto = missing.length === 1 && missing[0] === "Profile photo";
  const href = onlyPhoto ? "/profile" : "/onboarding?next=/feed";
  const shown = missing.slice(0, 3).join(", ");
  const more = missing.length - 3;

  return (
    // The reminder card
    <aside
      aria-label="Complete your profile"
      className={`relative rounded-2xl border border-border bg-card p-4 shadow-sm delay-300 duration-500 animate-in fade-in fill-mode-backwards slide-in-from-bottom-3 motion-reduce:animate-none lg:shadow-lg lg:shadow-slate-900/[0.06] lg:slide-in-from-right-4 ${className}`}
    >
      <button
        type="button"
        onClick={closeReminder}
        aria-label="Close the reminder"
        className="absolute right-2.5 top-2.5 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      <div className="flex items-start gap-3 pr-7">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-orbit-soft text-orbit-ink">
          <UserRoundPen className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-snug text-foreground">Complete your profile</h2>
          <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
            A complete profile brings better collaborator and mentor suggestions.
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex items-center gap-3">
        {/* Completeness bar */}
        <div
          role="progressbar"
          aria-label="Profile completeness"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={score}
          className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary" style={{ width: `${score}%` }} />
        </div>
        <span className="text-sm font-semibold tabular-nums text-foreground">{score}%</span>
      </div>

      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
        Still missing: {shown}
        {more > 0 ? ` and ${more} more` : ""}.
      </p>

      <Link
        href={href}
        className="mt-3.5 inline-flex w-full items-center justify-center rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary/90"
      >
        Complete profile
      </Link>
    </aside>
  );
}

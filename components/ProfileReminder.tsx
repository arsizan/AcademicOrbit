"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { UserRoundPen, X } from "lucide-react";

/*
 * 3 Dec 2026: the reminder to complete the profile, on the Feed. On wide
 * screens it pops up at the top of the right column, where it covers
 * nothing; on phones and tablets it is a card above the post box. The X
 * closes it until the browser tab is closed (a new visit shows it again while
 * the profile is incomplete). Before, an incomplete profile was sent to the
 * setup form on every visit.
 */

const CLOSED_KEY = "academicorbit.profile-reminder.closed";

// Whether it was closed in this tab, shared by every copy on the page.
let closedInMemory = false;
const listeners = new Set<() => void>();
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}
function isClosed() {
  if (closedInMemory) return true;
  try {
    return window.sessionStorage.getItem(CLOSED_KEY) === "1";
  } catch {
    return false;
  }
}
const notClosedOnServer = () => false;
function closeReminder() {
  closedInMemory = true;
  try {
    window.sessionStorage.setItem(CLOSED_KEY, "1");
  } catch {
    // Storage is off: it stays closed until the page is reloaded.
  }
  listeners.forEach((onChange) => onChange());
}

export default function ProfileReminder({
  score,
  missing,
  className = "",
}: {
  score: number;
  missing: string[];
  /** Where it shows (the Feed has one copy for phones, one for wide screens). */
  className?: string;
}) {
  const closed = useSyncExternalStore(subscribe, isClosed, notClosedOnServer);

  if (closed || score >= 100 || missing.length === 0) return null;

  // The photo is added on the profile page; everything else in the setup form.
  const onlyPhoto = missing.length === 1 && missing[0] === "Profile photo";
  const href = onlyPhoto ? "/profile" : "/onboarding?next=/feed";
  const shown = missing.slice(0, 3).join(", ");
  const more = missing.length - 3;

  return (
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

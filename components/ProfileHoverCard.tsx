"use client";

// Profile card that opens when the pointer rests on an author's name in a post (like Facebook):
// photo, name, department, email and View Profile. Keyboard focus opens it too; a tap just opens the profile.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Props from PostList: the person (id, name, email, department, photo), a subtitle, the name
 * element (children) and onViewProfile.
 */
type ProfileHoverCardProps = {
  profileId: string | null;
  fullName: string | null | undefined;
  email: string | null | undefined;
  department: string | null | undefined;
  profilePicUrl: string | null | undefined;
  subtitle?: string;
  children: ReactNode;
  onViewProfile: (profileId: string) => void;
};

/** Name to show (full name, else the email name). */
function getDisplayName(
  fullName: string | null | undefined,
  email: string | null | undefined,
) {
  return fullName || email?.split("@")[0] || "AcademicOrbit User";
}

/** The card opens after the pointer rests this long on the name. */
const OPEN_DELAY_MS = 300;
/** The card closes this long after the pointer leaves (coming back keeps it open). */
const CLOSE_DELAY_MS = 300;
/** Space between the name and the card. */
const GAP_PX = 8;
/** The card keeps this distance from the window's edges. */
const EDGE_PX = 8;
/** Height of the top bar (the card never goes under it). */
const TOP_BAR_PX = 60;

/** True when the name got focus from the keyboard (then the card opens at once). */
function focusedByKeyboard(target: EventTarget) {
  try {
    return target instanceof HTMLElement && target.matches(":focus-visible");
  } catch {
    return true;
  }
}

/** Wraps the author's name (children). onViewProfile opens the profile (PostList's handler). */
export default function ProfileHoverCard({
  profileId,
  fullName,
  email,
  department,
  profilePicUrl,
  subtitle,
  children,
  onViewProfile,
}: ProfileHoverCardProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | undefined>(undefined);

  const displayName = getDisplayName(fullName, email);

  /** Opens / closes after a short wait; the pointer coming back cancels a close. */
  const openOrCloseSoon = (next: boolean) => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(
      () => setOpen(next),
      next ? OPEN_DELAY_MS : CLOSE_DELAY_MS,
    );
  };
  /** Pointer on the card: cancel the waiting close. */
  const stayAsIs = () => window.clearTimeout(timerRef.current);
  /** Opens / closes at once (keyboard, Escape). */
  const openNow = (next: boolean) => {
    window.clearTimeout(timerRef.current);
    setOpen(next);
  };
  /** True for a mouse (a finger has no hover). */
  const isMouse = (event: React.PointerEvent) => event.pointerType !== "touch";

  // On leaving: stops a waiting timer.
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  // While open: Escape closes the card.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      window.clearTimeout(timerRef.current);
      setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  /** Puts the card below (or above) the name, inside the window, and again on resize. */
  const placeCard = useCallback((card: HTMLDivElement | null) => {
    cardRef.current = card;
    if (!card) return;

    const place = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const name = trigger.getBoundingClientRect();
      const width = card.offsetWidth;
      const height = card.offsetHeight;
      const roomBelow = window.innerHeight - name.bottom - GAP_PX - EDGE_PX;
      const roomAbove = name.top - TOP_BAR_PX - GAP_PX - EDGE_PX;
      const below = roomBelow >= height || roomBelow >= roomAbove;
      const top = below ? name.bottom + GAP_PX : name.top - GAP_PX - height;
      const maxLeft = document.documentElement.clientWidth - width - EDGE_PX;
      const left = Math.max(EDGE_PX, Math.min(name.left, maxLeft));
      const frame = card.offsetParent;
      let originTop = -window.scrollY;
      let originLeft = -window.scrollX;
      if (frame && frame !== document.body && frame !== document.documentElement) {
        const box = frame.getBoundingClientRect();
        originTop = box.top + frame.clientTop;
        originLeft = box.left + frame.clientLeft;
      }
      card.style.top = `${Math.round(top - originTop)}px`;
      card.style.left = `${Math.round(left - originLeft)}px`;
      card.dataset.side = below ? "below" : "above";
    };

    place();
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      cardRef.current = null;
    };
  }, []);

  return (
    <>
      <div
        ref={triggerRef}
        className="relative inline-flex"
        onPointerEnter={(event) => {
          if (isMouse(event)) openOrCloseSoon(true);
        }}
        onPointerLeave={(event) => {
          if (isMouse(event)) openOrCloseSoon(false);
        }}
        onFocus={(event) => {
          if (focusedByKeyboard(event.target)) openNow(true);
        }}
        onBlur={(event) => {
          if (cardRef.current?.contains(event.relatedTarget as Node | null)) return;
          openNow(false);
        }}
      >
        {children}
      </div>

      {open && profileId && createPortal(
        <div
          ref={placeCard}
          onPointerEnter={stayAsIs}
          onPointerLeave={(event) => {
            if (isMouse(event)) openOrCloseSoon(false);
          }}
          className="group absolute left-0 top-0 z-[45] w-80 max-w-[calc(100vw-16px)] rounded-3xl border border-gray-100 bg-white p-5 shadow-xl"
        >
          <div
            aria-hidden="true"
            className="absolute inset-x-0 h-[10px] group-data-[side=below]:bottom-full group-data-[side=above]:top-full"
          />
          <div className="flex items-start gap-4">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-accent">
              {profilePicUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profilePicUrl}
                  alt={displayName}
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-2xl font-bold text-blue-700">
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <h3 className="truncate text-lg font-bold text-gray-950">
                {displayName}
              </h3>

              <p className="mt-1 text-sm text-gray-500">
                {department || "Research community"}
              </p>

              {email && (
                <p className="mt-1 truncate text-xs text-gray-500">{email}</p>
              )}
            </div>
          </div>

          <div className="mt-4 rounded-2xl bg-gray-50 p-3">
            <p className="text-sm leading-6 text-gray-600">
              {subtitle ||
                "View this researcher's profile to see bio, skills, interests, and recent research activity."}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onViewProfile(profileId)}
            className="mt-4 w-full rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            View Profile
          </button>
        </div>,
        document.querySelector("main") ?? document.body,
      )}
    </>
  );
}
"use client";

// Terms / Privacy acceptance for accounts made before the Terms existed or before a new version:
// a box that must be answered (age 18+ and accept) before using the site. New accounts accept on the
// sign-up form. Not shown on Profile and Settings (to read, download or delete one's data). Shown by AppNav.

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/feedback";
import { logDev } from "@/lib/log";
import { CONTACT_EMAIL, MINIMUM_AGE, TERMS_DATE_LABEL, TERMS_VERSION } from "@/lib/legal";

/** none, first (never accepted) or updated (accepted an older version). */
type Need = "none" | "first" | "updated";

/** userId = the signed-in member (from AppNav). */
export default function TermsGate({ userId }: { userId: string }) {
  const pathname = usePathname() || "";
  const [need, setNeed] = useState<Need>("none");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  // Checks my accepted version (user_consents) against the current one (database function
  // current_terms_version).
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    Promise.all([
      supabase.from("user_consents").select("terms_version").eq("user_id", userId).maybeSingle(),
      supabase.rpc("current_terms_version"),
    ])
      .then(([consent, current]) => {
        if (cancelled) return;
        if (consent.error || current.error) {
          logDev("TERMS CHECK ERROR:", consent.error || current.error);
          return;
        }
        if (current.data !== TERMS_VERSION) return;
        if (!consent.data) setNeed("first");
        else if (consent.data.terms_version !== TERMS_VERSION) setNeed("updated");
      })
      .catch((error) => logDev("TERMS CHECK ERROR:", error));

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const open = need !== "none" && !pathname.startsWith("/profile") && !pathname.startsWith("/settings");

  // Opens the box as a modal <dialog>: the page behind cannot be used until it is answered.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    firstFieldRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [open]);

  if (!open) return null;

  /** "Agree and continue": both boxes must be ticked; saves the answer with the database function accept_terms. */
  const handleAccept = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setProblem("");

    if (!ageConfirmed) {
      setProblem(`AcademicOrbit is for people aged ${MINIMUM_AGE} or older. Tick the box to confirm your age.`);
      firstFieldRef.current?.focus();
      return;
    }
    if (!accepted) {
      setProblem("Tick the box to accept the Terms of Service and the Privacy Policy.");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.rpc("accept_terms", { p_version: TERMS_VERSION, p_age_confirmed: true });
      if (error) {
        logDev("ACCEPT TERMS ERROR:", error);
        setProblem(friendlyError(error, "Could not save your answer. Please try again."));
        return;
      }
      setNeed("none");
    } catch (error) {
      logDev("ACCEPT TERMS ERROR:", error);
      setProblem(friendlyError(error, "Could not save your answer. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  /** "Log out" instead of accepting. */
  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: "local" });
    window.location.replace("/");
  };

  const linkClass = "font-semibold text-primary underline underline-offset-2 hover:no-underline";
  const termsLinks = (
    <>
      <Link href="/terms" target="_blank" rel="noopener noreferrer" className={linkClass}>
        Terms of Service
      </Link>{" "}
      and{need === "first" ? " a" : " our"}{" "}
      <Link href="/privacy" target="_blank" rel="noopener noreferrer" className={linkClass}>
        Privacy Policy
      </Link>
    </>
  );

  return (
    // The box
    <dialog
      ref={dialogRef}
      aria-labelledby="terms-gate-title"
      aria-describedby="terms-gate-text"
      onCancel={(event) => event.preventDefault()}
      onClose={() => {
        const dialog = dialogRef.current;
        if (dialog && dialog.isConnected && !dialog.open) dialog.showModal();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <h2 id="terms-gate-title" className="text-lg font-bold text-foreground">
        Our Terms and Privacy Policy
      </h2>
      <p id="terms-gate-text" className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {need === "updated" ? (
          <>
            We updated our {termsLinks} on {TERMS_DATE_LABEL}. Please read them and confirm to continue.
            <span className="mt-2 block">
              New: your profile and the posts you publish as public get a public page that people without an
              account and search engines can read. Your email address, private posts and restricted papers are
              never shown, and you can switch the page off in Settings.
            </span>
          </>
        ) : (
          <>
            AcademicOrbit now has {termsLinks}. They explain what we store, who can see it and the rules for using
            AcademicOrbit. Please read them and confirm to continue.
          </>
        )}
      </p>

      {/* Form: confirm age, accept Terms and Privacy Policy, Log out / Agree and continue */}
      <form onSubmit={handleAccept} noValidate className="mt-5 space-y-3">
        <label htmlFor="terms-gate-age" className="flex items-start gap-3 text-sm text-foreground">
          <input
            ref={firstFieldRef}
            id="terms-gate-age"
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            checked={ageConfirmed}
            onChange={(e) => setAgeConfirmed(e.target.checked)}
          />
          <span>I am {MINIMUM_AGE} years old or older.</span>
        </label>

        <label htmlFor="terms-gate-accept" className="flex items-start gap-3 text-sm text-foreground">
          <input
            id="terms-gate-accept"
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
          />
          <span>I agree to the Terms of Service and the Privacy Policy.</span>
        </label>

        {problem && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
            {problem}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
          >
            Log out
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-primary px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-primary/90 disabled:opacity-60"
          >
            {saving ? "Saving…" : "Agree and continue"}
          </button>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Do not agree? Log out, or open{" "}
          <Link href="/settings" className={linkClass}>
            Settings
          </Link>{" "}
          to download your data or delete your account.
          {CONTACT_EMAIL ? (
            <>
              {" "}Questions:{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
                {CONTACT_EMAIL}
              </a>
              .
            </>
          ) : null}
        </p>
      </form>
    </dialog>
  );
}

"use client";

// Settings page (/settings): links to the profile, the public page switch, change password,
// download my data, admin console, log out, legal pages and delete account.

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Globe,
  KeyRound,
  LogOut,
  ShieldCheck,
  Trash2,
  UserRound,
  UserRoundPen,
} from "lucide-react";
import AppNav from "@/components/AppNav";
import AppSkeleton from "@/components/AppSkeleton";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { supabase } from "@/lib/supabase";
import { confirmAction, friendlyError, notify } from "@/lib/feedback";
import { logDev } from "@/lib/log";

/** How many files are deleted per storage request when an account is deleted. */
const REMOVE_BATCH = 100;

/** Saves data as a .json file in the browser. Called by handleDownloadData. */
function downloadJson(data: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Style of a settings card. */
const card = "rounded-2xl border border-border bg-card shadow-sm";
/** Style of one clickable row in a card. */
const rowClass =
  "flex w-full items-center gap-3.5 px-5 py-4 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60";

/** Round icon at the left of a settings row (red tone for the delete row). */
function RowIcon({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "danger" }) {
  return (
    <span
      className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full ${
        tone === "danger" ? "bg-red-50 text-red-700" : "bg-muted text-foreground"
      }`}
    >
      {children}
    </span>
  );
}

/** Title + small text of a settings row. */
function RowText({ title, text, tone = "plain" }: { title: string; text: string; tone?: "plain" | "danger" }) {
  return (
    <span className="min-w-0 flex-1">
      <span className={`block text-[15px] font-semibold ${tone === "danger" ? "text-red-700" : "text-foreground"}`}>{title}</span>
      <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{text}</span>
    </span>
  );
}

/** Small heading above a group of settings rows. */
function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="mb-2.5 px-1 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
      {children}
    </h2>
  );
}

/** The Settings page. Rendered by app/settings/page.tsx. */
export default function SettingsClient() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [publicPage, setPublicPage] = useState<boolean | null>(null);
  const [savingPublicPage, setSavingPublicPage] = useState(false);
  const [downloadingData, setDownloadingData] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  // On open: checks sign-in, loads the public-page switch from profiles and asks is_admin()
  // (to show the Admin console row).
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const authUser = await getCurrentUserSafe();
        if (!authUser) {
          router.push("/auth/login?next=/settings");
          return;
        }
        if (cancelled) return;
        setUserId(authUser.id);
        setEmail(authUser.email ?? "");

        const [{ data: profile, error }, { data: adminFlag }] = await Promise.all([
          supabase.from("profiles").select("*").eq("id", authUser.id).maybeSingle(),
          supabase.rpc("is_admin"),
        ]);
        if (error) logDev("SETTINGS PROFILE ERROR:", error);
        if (cancelled) return;

        setPublicPage(typeof profile?.public_profile === "boolean" ? profile.public_profile : null);
        setIsAdmin(adminFlag === true);
      } catch (error) {
        if (isAuthLockError(error)) {
          logDev("SETTINGS AUTH LOCK ERROR:", error);
          return;
        }
        logDev("SETTINGS LOAD ERROR:", error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  /**
   * Runs on the "Public page" switch: turns the member's public page (/scholar/<id>) on or off
   * (profiles.public_profile).
   */
  const handleTogglePublicPage = async () => {
    if (!userId || publicPage === null || savingPublicPage) return;
    const next = !publicPage;
    setPublicPage(next);
    setSavingPublicPage(true);
    const { error } = await supabase.from("profiles").update({ public_profile: next }).eq("id", userId);
    setSavingPublicPage(false);
    if (error) {
      logDev("PUBLIC PAGE SWITCH ERROR:", error);
      setPublicPage(!next);
      notify(friendlyError(error, "Could not change your public page."), "error");
      return;
    }
    notify(
      next
        ? "Your public page is on. People without an account can now find your profile and public posts."
        : "Your public page is off. Only signed-in members can see your profile now.",
      "success",
    );
  };

  /**
   * Runs on "Download your data": calls the database function export_my_data() and saves the result
   * as academicorbit-data-<date>.json.
   */
  const handleDownloadData = async () => {
    setDownloadingData(true);
    try {
      const { data, error } = await supabase.rpc("export_my_data");
      if (error || !data) {
        logDev("EXPORT DATA ERROR:", error);
        notify(friendlyError(error, "Could not prepare your data."), "error");
        return;
      }
      const day = new Date().toISOString().slice(0, 10);
      downloadJson(data, `academicorbit-data-${day}.json`);
      notify("Your data was downloaded as a JSON file.", "success");
    } finally {
      setDownloadingData(false);
    }
  };

  /**
   * Runs on "Delete my account" (the member must type DELETE and confirm): deletes the member's files
   * (my_storage_objects, then storage remove in batches), then delete_my_account() removes the account
   * and its data; then goes to the landing page.
   */
  const handleDeleteAccount = async () => {
    if (deleteConfirmation.trim() !== "DELETE") {
      notify("Type DELETE in capital letters to confirm.", "info");
      return;
    }

    const confirmed = await confirmAction({
      title: "Delete your account permanently?",
      message:
        "Your profile, posts, comments, messages, files and the workspaces you own are deleted for good. This cannot be undone.",
      confirmLabel: "Delete my account",
      tone: "danger",
    });
    if (!confirmed) return;

    setDeletingAccount(true);
    try {
      const { data: files, error: listError } = await supabase.rpc("my_storage_objects");
      if (listError) throw listError;

      const pathsByBucket = new Map<string, string[]>();
      ((files || []) as { bucket_id: string; name: string }[]).forEach((file) => {
        pathsByBucket.set(file.bucket_id, [...(pathsByBucket.get(file.bucket_id) || []), file.name]);
      });

      for (const [bucket, paths] of pathsByBucket) {
        for (let start = 0; start < paths.length; start += REMOVE_BATCH) {
          const { error: removeError } = await supabase.storage.from(bucket).remove(paths.slice(start, start + REMOVE_BATCH));
          if (removeError) throw removeError;
        }
      }

      const { error } = await supabase.rpc("delete_my_account", { p_confirm: "DELETE" });
      if (error) throw error;

      await supabase.auth.signOut({ scope: "local" });
      notify("Your account was deleted. Thank you for using AcademicOrbit.", "success");
      router.replace("/");
    } catch (error) {
      logDev("DELETE ACCOUNT ERROR:", error);
      notify(friendlyError(error, "Could not delete your account. Please try again."), "error");
    } finally {
      setDeletingAccount(false);
    }
  };

  /** Runs on "Log out": signs out and opens /auth/login with a full page load. */
  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.replace("/auth/login");
  };

  if (loading) return <AppSkeleton activePage="settings" />;

  return (
    <main className="min-h-screen bg-background pb-24 lg:pb-12">
      <AppNav activePage="settings" />

      <div className="mx-auto max-w-[720px] px-4 py-8 sm:py-10">
        <header className="mb-7 px-1">
          <h1 className="font-serif text-[32px] font-semibold leading-tight tracking-tight text-foreground">Settings</h1>
          {email && (
            <p className="mt-1 text-[15px] text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">{email}</span>
            </p>
          )}
        </header>

        <div className="space-y-8">
          {/* Profile links */}
          <section aria-labelledby="settings-profile">
            <SectionHeading id="settings-profile">Profile</SectionHeading>
            <div className={`${card} divide-y divide-border overflow-hidden`}>
              <Link href="/profile" className={rowClass}>
                <RowIcon><UserRound className="h-5 w-5" aria-hidden="true" /></RowIcon>
                <RowText title="Your profile" text="Your posts, research, skills and interests, as other members see them." />
                <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Link href="/onboarding?next=/settings" className={rowClass}>
                <RowIcon><UserRoundPen className="h-5 w-5" aria-hidden="true" /></RowIcon>
                <RowText title="Profile details" text="Role, academic level, research area, expertise and the rest of your profile setup." />
                <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </div>
          </section>

          {publicPage !== null && (
            // Visibility: public page switch
            <section aria-labelledby="settings-visibility">
              <SectionHeading id="settings-visibility">Visibility</SectionHeading>
              <div className={`${card} p-5`}>
                <div className="flex items-start gap-3.5">
                  <RowIcon><Globe className="h-5 w-5" aria-hidden="true" /></RowIcon>
                  <div className="min-w-0 flex-1">
                    <h3 id="public-page-heading" className="text-[15px] font-semibold text-foreground">Public page</h3>
                    <p id="public-page-text" className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
                      {publicPage
                        ? "On: people without an account and search engines can see your profile and your public posts. Your email address and private posts are never shown."
                        : "Off: only signed-in members can see your profile and posts."}
                    </p>
                    {publicPage && (
                      <a
                        href={`/scholar/${userId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2.5 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                      >
                        See your public page <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={publicPage}
                    aria-labelledby="public-page-heading"
                    aria-describedby="public-page-text"
                    onClick={handleTogglePublicPage}
                    disabled={savingPublicPage}
                    className={`relative mt-1 inline-flex h-7 w-12 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
                      publicPage ? "bg-primary" : "bg-slate-300"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        publicPage ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Account: password, download data, admin, log out */}
          <section aria-labelledby="settings-account">
            <SectionHeading id="settings-account">Account</SectionHeading>
            <div className={`${card} divide-y divide-border overflow-hidden`}>
              <a href="/auth/forgot-password" className={rowClass}>
                <RowIcon><KeyRound className="h-5 w-5" aria-hidden="true" /></RowIcon>
                <RowText title="Change password" text="We email you a link to set a new password." />
                <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
              </a>
              <button type="button" onClick={handleDownloadData} disabled={downloadingData} className={rowClass}>
                <RowIcon><Download className="h-5 w-5" aria-hidden="true" /></RowIcon>
                <RowText
                  title={downloadingData ? "Preparing your data…" : "Download my data"}
                  text="Your profile, posts, comments, requests, connections and messages, as one JSON file."
                />
              </button>
              {isAdmin && (
                <Link href="/admin" className={rowClass}>
                  <RowIcon><ShieldCheck className="h-5 w-5" aria-hidden="true" /></RowIcon>
                  <RowText title="Admin console" text="Reported posts, error reports and the audit log." />
                  <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              )}
              <button type="button" onClick={handleLogout} className={rowClass}>
                <RowIcon tone="danger"><LogOut className="h-5 w-5" aria-hidden="true" /></RowIcon>
                <RowText title="Log out" text="Sign out of AcademicOrbit on this device." tone="danger" />
              </button>
            </div>
          </section>

          {/* Legal: privacy and terms */}
          <section aria-labelledby="settings-legal">
            <SectionHeading id="settings-legal">Legal</SectionHeading>
            <div className={`${card} divide-y divide-border overflow-hidden`}>
              <Link href="/privacy" className={rowClass}>
                <RowIcon><ShieldCheck className="h-5 w-5" aria-hidden="true" /></RowIcon>
                <RowText title="Privacy Policy" text="What we store about you and why." />
                <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Link href="/terms" className={rowClass}>
                <RowIcon><FileText className="h-5 w-5" aria-hidden="true" /></RowIcon>
                <RowText title="Terms of Service" text="The rules for using AcademicOrbit." />
                <ChevronRight className="h-5 w-5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </div>
          </section>

          {/* Danger zone: delete account */}
          <section aria-labelledby="settings-delete">
            <SectionHeading id="settings-delete">Delete account</SectionHeading>
            <div className={`${card} p-5`}>
              {!showDeleteAccount ? (
                <div className="flex flex-wrap items-center gap-3.5">
                  <RowIcon tone="danger"><Trash2 className="h-5 w-5" aria-hidden="true" /></RowIcon>
                  <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-muted-foreground">
                    Deletes your profile, posts, comments, messages and files for good.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowDeleteAccount(true)}
                    className="rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50"
                  >
                    Delete my account…
                  </button>
                </div>
              ) : (
                <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-red-800">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete account
                  </h3>
                  <p className="text-[13px] leading-relaxed text-red-800">
                    This permanently deletes your profile, posts, comments, messages, uploaded files and
                    connections, and the workspaces you own (for all their members). Download your data first
                    if you want a copy.
                  </p>
                  <div>
                    <label htmlFor="delete-account-confirm" className="block text-xs font-semibold text-red-800">
                      Type DELETE to confirm
                    </label>
                    <input
                      id="delete-account-confirm"
                      type="text"
                      autoComplete="off"
                      value={deleteConfirmation}
                      onChange={(event) => setDeleteConfirmation(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-sm text-foreground focus:border-red-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteAccount}
                      disabled={deletingAccount || deleteConfirmation.trim() !== "DELETE"}
                      className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {deletingAccount ? "Deleting…" : "Delete my account permanently"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDeleteAccount(false);
                        setDeleteConfirmation("");
                      }}
                      disabled={deletingAccount}
                      className="rounded-lg px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-100"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

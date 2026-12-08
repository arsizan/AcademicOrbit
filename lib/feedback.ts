// Messages and questions for the user (instead of alert / confirm / prompt), shown by
// components/FeedbackHost.tsx. Works from any file:
// notify("Saved.", "success");   if (await confirmAction({ message: "Delete?" })) ...
// friendlyError(error, "Could not save.") turns an error into a plain sentence.

import { isCaptchaError } from "@/lib/captcha";

/** success, error or info. */
export type NoticeKind = "success" | "error" | "info";

/** A short message on screen. */
export type Notice = {
  id: number;
  kind: NoticeKind;
  message: string;
};

/** A question (confirm, or text to copy) waiting for an answer. */
export type DialogRequest = {
  id: number;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: "default" | "danger";
  copyText?: string;
  returnFocus: HTMLElement | null;
  resolve: (confirmed: boolean) => void;
};

/** FeedbackHost's listener for messages. */
type NoticeListener = (notice: Notice) => void;
/** FeedbackHost's listener for questions. */
type DialogListener = (dialog: DialogRequest) => void;

/** Who shows the messages (FeedbackHost). */
const noticeListeners = new Set<NoticeListener>();
/** Who shows the questions (FeedbackHost). */
const dialogListeners = new Set<DialogListener>();
/** Messages sent before FeedbackHost was ready (the last 5 are kept). */
const pendingNotices: Notice[] = [];
/** Questions asked before FeedbackHost was ready. */
const pendingDialogs: DialogRequest[] = [];
/** Next message / question id. */
let nextId = 1;

/** Shows a short message. kind = success, error or info. */
export function notify(message: string, kind: NoticeKind = "info") {
  const notice: Notice = { id: nextId++, kind, message };

  if (noticeListeners.size === 0) {
    pendingNotices.push(notice);
    if (pendingNotices.length > 5) pendingNotices.shift();
    return;
  }

  noticeListeners.forEach((listener) => listener(notice));
}

/** FeedbackHost starts listening for messages (and gets the waiting ones). */
export function subscribeToNotices(listener: NoticeListener) {
  noticeListeners.add(listener);
  pendingNotices.splice(0).forEach((notice) => listener(notice));
  return () => {
    noticeListeners.delete(listener);
  };
}

/** Asks a question and waits for the answer (true / false). */
function openDialog(options: Omit<DialogRequest, "id" | "resolve" | "returnFocus">) {
  return new Promise<boolean>((resolve) => {
    const focused = typeof document === "undefined" ? null : document.activeElement;
    const dialog: DialogRequest = {
      ...options,
      id: nextId++,
      returnFocus: focused instanceof HTMLElement ? focused : null,
      resolve,
    };

    if (dialogListeners.size === 0) {
      pendingDialogs.push(dialog);
      return;
    }

    dialogListeners.forEach((listener) => listener(dialog));
  });
}

/** FeedbackHost starts listening for questions. */
export function subscribeToDialogs(listener: DialogListener) {
  dialogListeners.add(listener);
  pendingDialogs.splice(0).forEach((dialog) => listener(dialog));
  return () => {
    dialogListeners.delete(listener);
  };
}

/** Asks a yes / no question; resolves true when the user confirms. tone "danger" = red button. */
export function confirmAction({
  title = "Are you sure?",
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "default",
}: {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
}) {
  return openDialog({ title, message, confirmLabel, cancelLabel, tone });
}

/** Shows text the user can select and copy (when the clipboard is blocked). */
export function showCopyDialog(title: string, text: string) {
  return openDialog({
    title,
    message: "Select the text below and copy it.",
    confirmLabel: "Done",
    cancelLabel: "",
    tone: "default",
    copyText: text,
  });
}

/** The fields read from an error. */
type ErrorLike = {
  code?: string | number;
  message?: string;
  status?: number;
  statusCode?: string | number;
  name?: string;
};

/** True when a database call got no answer (the connection dropped): the change may have been saved anyway. */
export function isUnclearFailure(error: unknown) {
  if (!error || typeof error !== "object") return true;
  const code = (error as ErrorLike).code;
  return code === undefined || code === null || code === "";
}

/**
 * Turns a Supabase, database, storage or network error into a sentence the user can act on.
 * Raw database messages (tables, SQL) are never shown; fallback says what failed.
 */
export function friendlyError(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
) {
  if (!error) return fallback;

  const e = (typeof error === "object" ? error : { message: String(error) }) as ErrorLike;
  const code = e.code === undefined || e.code === null ? "" : String(e.code);
  const message = (e.message || "").toLowerCase();
  const status = Number(e.status ?? e.statusCode ?? 0);

  if (code === "P0001" || code === "P0002") {
    return e.message || fallback;
  }

  if (
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("load failed") ||
    message.includes("fetch failed")
  ) {
    return "Network problem. Check your internet connection and try again.";
  }

  if (
    code === "PGRST301" ||
    code === "PGRST303" ||
    message.includes("jwt expired") ||
    message.includes("invalid jwt") ||
    message.includes("refresh token")
  ) {
    return "Your session has expired. Please log in again.";
  }

  if (code === "23505" || message.includes("duplicate key")) {
    return "This already exists.";
  }

  if (
    code === "42501" ||
    status === 401 ||
    status === 403 ||
    message.includes("row-level security") ||
    message.includes("permission denied")
  ) {
    return "You don't have permission to do that.";
  }

  if (code === "23503") {
    return "This item no longer exists, or something else depends on it.";
  }

  if (code === "22001") {
    return "Some of the text is too long.";
  }

  if (code === "23502" || code === "23514" || code === "22P02" || code === "22023" || code === "22007") {
    return "Some of the information is missing or not valid.";
  }

  if (code === "PGRST116") {
    return "This item was not found.";
  }

  if (code === "57014" || message.includes("timeout") || message.includes("timed out")) {
    return "This took too long. Please try again.";
  }

  if (status === 413 || message.includes("exceeded the maximum allowed size") || message.includes("payload too large")) {
    return "The file is too large.";
  }

  if (message.includes("mime type") || message.includes("invalid_mime_type")) {
    return "This file type is not allowed.";
  }

  if (status === 429 || message.includes("rate limit") || message.includes("too many requests")) {
    return "Too many attempts. Please wait a moment and try again.";
  }

  return fallback;
}

/** Sign-in, sign-up and password errors from Supabase Auth, with clearer wording for the common ones. */
export function friendlyAuthError(error: unknown, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;

  const e = (typeof error === "object" ? error : { message: String(error) }) as ErrorLike;
  const code = e.code === undefined || e.code === null ? "" : String(e.code);
  const message = (e.message || "").toLowerCase();

  if (isCaptchaError(e)) {
    return "The security check failed or expired. Complete it again, then retry.";
  }

  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "Email or password is incorrect.";
  }

  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "Confirm your email first. Check your inbox for the link.";
  }

  if (code === "user_already_exists" || message.includes("already registered")) {
    return "An account with this email already exists. Log in instead.";
  }

  if (code === "same_password") {
    return "Choose a password different from your current one.";
  }

  if (
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit" ||
    Number(e.status) === 429 ||
    message.includes("rate limit")
  ) {
    return "Too many attempts. Please wait a few minutes and try again.";
  }

  if (message.includes("failed to fetch") || message.includes("network")) {
    return "Network problem. Check your internet connection and try again.";
  }

  return e.message || fallback;
}

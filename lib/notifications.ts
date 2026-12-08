// Notifications: safe links and creating a notification for another member.

import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/log";
import { sameSitePath } from "@/lib/safePath";

/**
 * A notification's link, only if it stays inside this site, else fallback. (The link was written by
 * another member's browser, so it is not trusted.)
 */
export function safeInternalPath(link: string | null | undefined, fallback: string) {
  return sameSitePath(link) ?? fallback;
}

/** Kinds of notifications. */
export type NotificationType =
  | "collaboration_request"
  | "profile_request"
  | "paper_access_request"
  | "request_accepted"
  | "request_declined"
  | "paper_access_approved"
  | "paper_access_rejected"
  | "comment"
  | "system";

/** What a new notification needs: who gets it, who caused it, type, title, text, link and related ids. */
type CreateNotificationInput = {
  recipientId: string | null | undefined;
  actorId: string | null | undefined;
  notificationType: NotificationType;
  title: string;
  body?: string | null;
  linkUrl?: string | null;
  contentId?: string | null;
  requestId?: string | null;
  requestKind?: string | null;
  metadata?: Record<string, unknown>;
};

/**
 * Inserts a notification for recipientId (does nothing without recipient or actor). Used by post
 * actions (comment, collaboration request, full paper request) and the Recommendations page.
 */
export async function createNotification({
  recipientId,
  actorId,
  notificationType,
  title,
  body = null,
  linkUrl = null,
  contentId = null,
  requestId = null,
  requestKind = null,
  metadata = {},
}: CreateNotificationInput) {
  if (!recipientId || !actorId) {
    return { error: null };
  }

  if (recipientId === actorId) {
    return { error: null };
  }

  const { error } = await supabase.from("notifications").insert({
    recipient_id: recipientId,
    actor_id: actorId,
    notification_type: notificationType,
    title,
    body,
    link_url: linkUrl,
    content_id: contentId,
    request_id: requestId,
    request_kind: requestKind,
    is_read: false,
    metadata,
  });

  if (error) {
    logDev("CREATE NOTIFICATION ERROR:", error);
  }

  return { error };
}
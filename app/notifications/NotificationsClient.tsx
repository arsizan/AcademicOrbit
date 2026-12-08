"use client";

// Notifications page (/notifications): data and actions. Loads the member's notifications (15 at a time),
// listens for new ones live, marks them read and opens their link. Drawn by ./UI.tsx (NotificationsUI).

import { useEffect, useRef, useState } from "react";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { safeInternalPath } from "@/lib/notifications";
import NotificationsUI, { type NotificationRow } from "./UI";
import LoadError from "@/components/LoadError";
import { logDev } from "@/lib/log";

/** How many notifications are loaded at first and with each "Load more". */
const NOTIFICATION_PAGE_SIZE = 15;

/** Holds the list and handlers and passes them to NotificationsUI. Rendered by app/notifications/page.tsx. */
export default function NotificationsClient() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [userId, setUserId] = useState("");
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const notificationLimitRef = useRef(NOTIFICATION_PAGE_SIZE);
  const loadingMoreRef = useRef(false);
  const requestCounterRef = useRef(0);
  const shownRequestRef = useRef(0);

  /**
   * Loads the newest notifications of currentUserId (the signed-in member) plus the total and unread counts.
   * Called on open, on "Load more" and when a live change arrives.
   */
  const loadNotifications = async (currentUserId: string) => {
    const requestId = ++requestCounterRef.current;
    const limit = notificationLimitRef.current;

    const [listResult, unreadResult] = await Promise.all([
      supabase
        .from("notifications")
        .select(
          "id, recipient_id, actor_id, notification_type, title, body, link_url, content_id, request_id, request_kind, is_read, created_at, read_at",
          { count: "exact" },
        )
        .eq("recipient_id", currentUserId)
        .order("created_at", { ascending: false })
        .limit(limit),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_id", currentUserId)
        .eq("is_read", false),
    ]);

    if (requestId <= shownRequestRef.current) return;

    if (listResult.error) {
      logDev("LOAD NOTIFICATIONS PAGE ERROR:", listResult.error);
      if (shownRequestRef.current === 0) setLoadError(true);
      setLoading(false);
      return;
    }

    shownRequestRef.current = requestId;

    const rows = (listResult.data || []) as NotificationRow[];
    setNotifications(rows);
    setTotalCount(listResult.count ?? rows.length);

    if (unreadResult.error) {
      logDev("COUNT UNREAD NOTIFICATIONS ERROR:", unreadResult.error);
      setUnreadTotal(rows.filter((item) => !item.is_read).length);
    } else {
      setUnreadTotal(unreadResult.count ?? 0);
    }

    setLoading(false);
  };

  /** Runs on "Load more": loads 15 more. */
  const handleLoadMore = async () => {
    if (!userId || loadingMoreRef.current) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    notificationLimitRef.current += NOTIFICATION_PAGE_SIZE;

    try {
      await loadNotifications(userId);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  // On open: checks sign-in (else /auth/login), then loads the notifications.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const authUser = await getCurrentUserSafe();

        if (!authUser) {
          router.push("/auth/login");
          return;
        }

        if (cancelled) return;

        setUserId(authUser.id);
        await loadNotifications(authUser.id);
      } catch (error) {
        logDev(
          isAuthLockError(error) ? "NOTIFICATIONS AUTH LOCK ERROR:" : "NOTIFICATIONS LOAD ERROR:",
          error,
        );
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [router]);

  // Live updates: listens to the notifications table (Supabase Realtime) for this member and reloads.
  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`notifications-page-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        async () => {
          await loadNotifications(userId);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  /** Marks one notification read. notificationId comes from the clicked notification in NotificationsUI. */
  const handleMarkRead = async (notificationId: string) => {
    if (!userId) return;

    const { error } = await supabase
      .from("notifications")
      .update({
        is_read: true,
        read_at: new Date().toISOString(),
      })
      .eq("id", notificationId)
      .eq("recipient_id", userId);

    if (error) {
      logDev("MARK READ PAGE ERROR:", error);
      return;
    }

    await loadNotifications(userId);
  };

  /** Runs on "Mark all as read": marks every unread notification of the member read. */
  const handleMarkAllRead = async () => {
    if (!userId) return;

    const { error } = await supabase
      .from("notifications")
      .update({
        is_read: true,
        read_at: new Date().toISOString(),
      })
      .eq("recipient_id", userId)
      .eq("is_read", false);

    if (error) {
      logDev("MARK ALL READ PAGE ERROR:", error);
      return;
    }

    await loadNotifications(userId);
  };

  /** Runs when a notification is clicked: marks it read and opens its link (only pages on this site). */
  const handleOpenNotification = async (notification: NotificationRow) => {
    if (!notification.is_read) {
      await handleMarkRead(notification.id);
    }

    router.push(safeInternalPath(notification.link_url, "/feed"));
  };

  if (loadError) return <LoadError activePage="notifications" />;

  return (
    <NotificationsUI
      loading={loading}
      filter={filter}
      notifications={notifications}
      setFilter={setFilter}
      handleMarkRead={handleMarkRead}
      handleMarkAllRead={handleMarkAllRead}
      handleOpenNotification={handleOpenNotification}
      totalCount={totalCount}
      unreadTotal={unreadTotal}
      hasMore={notifications.length < totalCount}
      loadingMore={loadingMore}
      handleLoadMore={handleLoadMore}
    />
  );
}
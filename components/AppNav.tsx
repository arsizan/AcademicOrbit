"use client";

// Top bar of every page behind the login: logo, search box, page links with red counts (Requests,
// Messages), the Menu (all pages, and the page's own side menu on small screens), the notification bell
// and the account menu. On phones the page links are a bar at the bottom. Also shows TermsGate.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import NotificationBell from "@/components/NotificationBell";
import BrandLogo, { BrandName } from "@/components/BrandLogo";
import TermsGate from "@/components/TermsGate";
import {
  Search,
  Home,
  Users,
  UserPlus,
  MessageSquare,
  User,
  Grip,
  X,
  Compass,
  Orbit,
  ChevronDown,
  LogOut,
  FolderKanban,
  GraduationCap,
  Settings,
  Bell,
  ShieldCheck,
  FileText,
} from "lucide-react";
import { logDev } from "@/lib/log";

/** Which page is open (its link is highlighted). */
type ActivePage =
  | "feed"
  | "discover"
  | "researchers"
  | "network"
  | "requests"
  | "messages"
  | "profile"
  | "notifications"
  | "mentorship"
  | "workspace"
  | "search"
  | "admin"
  | "settings";

/**
 * activePage = the open page; menu = the page's own side menu (Feed), shown in the Menu on small
 * screens; hideBottomNav = hide the phone bar.
 */
type AppNavProps = {
  activePage: ActivePage;
  menu?: ReactNode;
  hideBottomNav?: boolean;
};

/** Wide screen (1024 px or more): the page's side columns are visible, so the Menu leaves them out. */
const WIDE_QUERY = "(min-width: 1024px)";
/** Lets React know when the screen width crosses 1024 px. */
function subscribeToWidth(onChange: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
/** True on a wide screen. */
const isWideNow = () => window.matchMedia(WIDE_QUERY).matches;
/** The server cannot know the width: assume a small screen. */
const isWideOnServer = () => false;

/** The top bar. Used by every signed-in page (activePage tells which link to highlight). */
export default function AppNav({ activePage, menu, hideBottomNav = false }: AppNavProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuLayerRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const isWide = useSyncExternalStore(subscribeToWidth, isWideNow, isWideOnServer);
  const pageMenu = menu && !isWide ? menu : null;

  const [userId, setUserId] = useState("");
  const [profilePicUrl, setProfilePicUrl] = useState<string | null>(null);
  const [userInitials, setUserInitials] = useState("U");
  const [userName, setUserName] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [searchText, setSearchText] = useState("");

  /**
   * Red counts: pending requests sent to me (research_requests, profile_requests, paper_access_requests)
   * and unread messages (my_conversation_summaries, muted chats not counted). currentUserId = me.
   */
  const loadCounts = useCallback(async (currentUserId: string) => {
    if (!currentUserId) {
      setPendingRequestCount(0);
      setUnreadMessageCount(0);
      return;
    }

    const [researchResult, profileResult, paperAccessResult] =
      await Promise.all([
        supabase
          .from("research_requests")
          .select("id", { count: "exact", head: true })
          .eq("receiver_id", currentUserId)
          .eq("status", "pending"),
        supabase
          .from("profile_requests")
          .select("id", { count: "exact", head: true })
          .eq("receiver_id", currentUserId)
          .eq("status", "pending"),
        supabase
          .from("paper_access_requests")
          .select("id", { count: "exact", head: true })
          .eq("owner_id", currentUserId)
          .eq("status", "pending"),
      ]);

    if (researchResult.error)
      logDev("NAV RESEARCH REQUEST COUNT ERROR:", researchResult.error);
    if (profileResult.error)
      logDev("NAV PROFILE REQUEST COUNT ERROR:", profileResult.error);
    if (paperAccessResult.error)
      logDev(
        "NAV PAPER ACCESS REQUEST COUNT ERROR:",
        paperAccessResult.error,
      );

    setPendingRequestCount(
      (researchResult.count || 0) +
        (profileResult.count || 0) +
        (paperAccessResult.count || 0),
    );

    const { data: summaries, error: unreadError } = await supabase.rpc(
      "my_conversation_summaries",
    );

    if (unreadError) {
      logDev("NAV UNREAD MESSAGE COUNT ERROR:", unreadError);
      setUnreadMessageCount(0);
      return;
    }

    const unreadCount = (
      (summaries || []) as { unread_count: number | string | null; muted?: boolean | null }[]
    ).reduce((total, row) => total + (row.muted ? 0 : Number(row.unread_count) || 0), 0);

    setUnreadMessageCount(unreadCount);
  }, []);

  /** My name, initials and photo for the account button. */
  const loadProfile = useCallback(async (currentUserId: string) => {
    const { data: profile } = await supabase
      .from("profiles")
      .select("profile_pic_url, full_name")
      .eq("id", currentUserId)
      .maybeSingle();

    if (profile) {
      setProfilePicUrl(profile.profile_pic_url);
      if (profile.full_name) {
        setUserName(String(profile.full_name).trim());
        const parts = String(profile.full_name).trim().split(/\s+/);
        const initials = (parts[0]?.[0] || "") + (parts[1]?.[0] || "");
        setUserInitials(initials.toUpperCase() || "U");
      }
    }
  }, []);

// On open: checks sign-in, loads the counts and my profile, and follows sign-in / sign-out
// (onAuthStateChange).
useEffect(() => {
  let mounted = true;
  let unsubscribe: (() => void) | undefined;

  const loadUserData = async (currentUserId: string) => {
    try {
      await Promise.all([
        loadCounts(currentUserId),
        loadProfile(currentUserId),
      ]);
    } catch (error) {
      logDev("APP NAV USER DATA ERROR:", error);
    }
  };

  const setupAuth = async () => {
    try {
      const user = await getCurrentUserSafe();

      if (!mounted) return;

      if (!user) {
        setUserId("");
        setPendingRequestCount(0);
        setUnreadMessageCount(0);
      } else {
        setUserId(user.id);

        await loadUserData(user.id);

        if (!mounted) return;
      }
    } catch (error) {
      if (!mounted) return;

      if (isAuthLockError(error)) {
        logDev("APP NAV AUTH LOCK ERROR:", error);
      } else {
        logDev("APP NAV AUTH ERROR:", error);
      }
    }

    if (!mounted) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user?.id || "";

      setUserId(nextUserId);

      if (!nextUserId) {
        setPendingRequestCount(0);
        setUnreadMessageCount(0);
        return;
      }

      window.setTimeout(() => {
        if (!mounted) return;

        void loadUserData(nextUserId);
      }, 0);
    });

    unsubscribe = () => subscription.unsubscribe();
  };

  void setupAuth();

  return () => {
    mounted = false;
    unsubscribe?.();
  };
}, [loadCounts, loadProfile]);

  // Keeps the counts live: reloads them on Supabase Realtime changes (messages, requests, chats),
  // when the browser tab gets focus, and on the academicorbit:refresh-nav-counts event (e.g. after muting a chat).
  useEffect(() => {
    if (!userId) return;

    const refreshCounts = () => loadCounts(userId);

    window.addEventListener("focus", refreshCounts);
    window.addEventListener("academicorbit:refresh-nav-counts", refreshCounts);

    const channel = supabase
      .channel(`app-nav-live-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages" },
        refreshCounts,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "research_requests",
          filter: `receiver_id=eq.${userId}`,
        },
        refreshCounts,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profile_requests",
          filter: `receiver_id=eq.${userId}`,
        },
        refreshCounts,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "paper_access_requests",
          filter: `owner_id=eq.${userId}`,
        },
        refreshCounts,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        refreshCounts,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversation_members",
          filter: `user_id=eq.${userId}`,
        },
        refreshCounts,
      )
      .subscribe();

    return () => {
      window.removeEventListener("focus", refreshCounts);
      window.removeEventListener(
        "academicorbit:refresh-nav-counts",
        refreshCounts,
      );
      supabase.removeChannel(channel);
    };
  }, [userId, loadCounts]);

  // While the Menu is open: it takes the focus; Escape or a press outside closes it.
  useEffect(() => {
    if (!menuOpen) return;
    menuPanelRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (menuLayerRef.current?.contains(target) || menuButtonRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [menuOpen]);

  // While the account menu is open: Escape or a press outside closes it.
  useEffect(() => {
    if (!accountOpen) return;
    accountMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAccountOpen(false);
      accountButtonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (accountMenuRef.current?.contains(target) || accountButtonRef.current?.contains(target)) return;
      setAccountOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [accountOpen]);

  /** Up / Down / Home / End move between the account menu's items. */
  const moveInAccountMenu = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      accountMenuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (event.key === "ArrowDown") next = (index + 1) % items.length;
    else if (event.key === "ArrowUp") next = (index - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "Tab") setAccountOpen(false);
    if (next < 0) return;
    event.preventDefault();
    items[next].focus();
  };

  /** Search box sent: opens /search?q=<text> (the Search page). */
  const handleGlobalSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    const value = searchText.trim();
    router.push(value ? `/search?q=${encodeURIComponent(value)}` : "/search");
  };

  /** Log out (account menu / Menu): signs out and loads /auth/login fresh, so nothing of the session stays. */
  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.replace("/auth/login");
  };

  const nav: {
    id: ActivePage;
    label: string;
    shortLabel?: string;
    icon: typeof Home;
    badge?: number;
  }[] = [
    { id: "feed", label: "Feed", icon: Home },
    { id: "discover", label: "Discover", icon: Compass },
    { id: "researchers", label: "Researchers", shortLabel: "People", icon: Users },
    { id: "network", label: "Network", icon: Orbit },
    {
      id: "requests",
      label: "Requests",
      icon: UserPlus,
      badge: pendingRequestCount,
    },
    {
      id: "messages",
      label: "Messages",
      icon: MessageSquare,
      badge: unreadMessageCount,
    },
    { id: "profile", label: "Profile", icon: User },
  ];

  /** Address of a page link (/feed, /discover, ...). */
  const routeFor = (id: ActivePage) => (id === "feed" ? "/feed" : `/${id}`);

  /** What a red count means, for screen readers (", 3 pending" / ", 2 unread"). */
  const badgeText = (id: ActivePage, count: number) =>
    `, ${count} ${id === "messages" ? "unread" : "pending"}`;

  const accountItem =
    "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-muted focus:bg-muted focus:outline-none";

  const shortcutSections: {
    title: string;
    items: { id?: ActivePage; href: string; label: string; text: string; icon: typeof Home; badge?: number }[];
  }[] = [
    {
      title: "Pages",
      items: [
        { id: "feed", href: "/feed", label: "Feed", text: "New posts from the community", icon: Home },
        { id: "discover", href: "/discover", label: "Discover", text: "Search published research", icon: Compass },
        { id: "researchers", href: "/researchers", label: "Researchers", text: "Find people by field or skill", icon: Users },
        { id: "network", href: "/network", label: "Network", text: "Your academic connections", icon: Orbit },
        { id: "requests", href: "/requests", label: "Requests", text: "Collaboration, connection and paper requests", icon: UserPlus, badge: pendingRequestCount },
        { id: "messages", href: "/messages", label: "Messages", text: "Chats and group chats", icon: MessageSquare, badge: unreadMessageCount },
        { id: "notifications", href: "/notifications", label: "Notifications", text: "Comments, requests and replies", icon: Bell },
        { id: "search", href: "/search", label: "Search", text: "Researchers, papers and topics", icon: Search },
      ],
    },
    {
      title: "Your space",
      items: [
        { id: "profile", href: "/profile", label: "Your profile", text: "Your posts and research", icon: User },
        { id: "workspace", href: "/workspace", label: "Workspaces", text: "Tasks, files and meetings with your team", icon: FolderKanban },
        { id: "mentorship", href: "/mentorship", label: "Mentorship", text: "Faculty and alumni mentors", icon: GraduationCap },
        { id: "settings", href: "/settings", label: "Settings", text: "Public page, password and your data", icon: Settings },
      ],
    },
  ];

  return (
    <>
      {/* Top bar */}
      <nav aria-label="Main" className="sticky top-0 z-50 border-b border-border bg-card">
        <div
          className="flex items-center gap-2 px-3 sm:gap-3 sm:px-4"
          style={{ height: 60 }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3 lg:basis-0">
            <Link
              href="/feed"
              aria-label="AcademicOrbit home"
              className="flex flex-shrink-0 items-center gap-2"
            >
              <BrandLogo size={34} />
              <BrandName className="hidden text-[19px] leading-none sm:block lg:hidden 2xl:block" />
            </Link>

            {/* Search box (researchers, papers, topics) */}
            <form
              role="search"
              onSubmit={handleGlobalSearch}
              className="relative min-w-0 flex-1 sm:max-w-sm lg:max-w-[240px] xl:max-w-[280px]"
            >
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                aria-label="Search researchers and papers"
                enterKeyHint="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search researchers, papers…"
                className="w-full rounded-full border border-transparent bg-muted py-2 pl-10 pr-4 text-sm transition-colors placeholder:text-muted-foreground focus:border-primary focus:bg-card focus:outline-none"
              />
            </form>
          </div>

          {/* Page links (wide screens) with red counts */}
          <div className="hidden h-full flex-none items-stretch justify-center gap-1 lg:flex">
            {nav
              .filter(({ id }) => id !== "profile")
              .map(({ id, label, icon: Icon, badge }) => {
                const active = activePage === id;
                return (
                  <Link
                    key={id}
                    href={routeFor(id)}
                    aria-current={active ? "page" : undefined}
                    className={`group relative flex min-w-[78px] flex-col items-center justify-center gap-1 px-2 text-[12px] font-medium transition-colors xl:min-w-[88px] ${
                      active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span className="relative">
                      <Icon aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={active ? 2.3 : 1.8} />
                      {badge && badge > 0 ? (
                        <span aria-hidden="true" className="absolute -right-2.5 -top-1.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white ring-2 ring-card">
                          {badge > 99 ? "99+" : badge}
                        </span>
                      ) : null}
                    </span>
                    {label}
                    {badge && badge > 0 ? <span className="sr-only">{badgeText(id, badge)}</span> : null}
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-1.5 bottom-0 h-[3px] rounded-t-full transition-colors ${
                        active ? "bg-orbit" : "bg-transparent group-hover:bg-border"
                      }`}
                    />
                  </Link>
                );
              })}
          </div>

          <div className="ml-auto flex flex-shrink-0 items-center gap-1 lg:ml-0 lg:flex-1 lg:basis-0 lg:justify-end">
            {/* Menu button */}
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Menu"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              className={`p-2 rounded-full transition-colors ${
                menuOpen
                  ? "bg-accent text-primary"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              <Grip aria-hidden="true" className="w-5 h-5" />
            </button>

            {/* Notification bell (NotificationBell.tsx) */}
            <NotificationBell />

            <div className="relative">
              {/* Account button and its menu: profile, workspaces, mentorship, settings, log out */}
              <button
                ref={accountButtonRef}
                type="button"
                onClick={() => setAccountOpen((open) => !open)}
                aria-label={profilePicUrl ? "Your account" : `Your account, ${userInitials}`}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                className="flex items-center gap-0.5 rounded-full p-0.5 transition-colors hover:bg-muted sm:pr-1.5"
              >
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-sm font-semibold text-white">
                  {profilePicUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={profilePicUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span aria-hidden="true">{userInitials}</span>
                  )}
                </span>
                <ChevronDown aria-hidden="true" className="hidden h-4 w-4 text-muted-foreground sm:block" />
              </button>

              {accountOpen && (
                <div
                  ref={accountMenuRef}
                  role="menu"
                  aria-label="Your account"
                  onKeyDown={moveInAccountMenu}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest("a, button")) setAccountOpen(false);
                  }}
                  className="absolute right-0 top-full z-[60] mt-2 w-60 overflow-hidden rounded-xl border border-border bg-card py-1.5 shadow-xl"
                >
                  <p className="truncate px-4 pb-2 pt-1.5 text-sm font-semibold text-foreground">
                    {userName || "Your account"}
                  </p>
                  <div className="border-t border-border" />
                  <Link role="menuitem" href="/profile" className={accountItem}>
                    <User aria-hidden="true" className="h-4 w-4 text-muted-foreground" /> View profile
                  </Link>
                  <Link role="menuitem" href="/workspace" className={accountItem}>
                    <FolderKanban aria-hidden="true" className="h-4 w-4 text-muted-foreground" /> Workspaces
                  </Link>
                  <Link role="menuitem" href="/mentorship" className={accountItem}>
                    <GraduationCap aria-hidden="true" className="h-4 w-4 text-muted-foreground" /> Mentorship
                  </Link>
                  <Link role="menuitem" href="/settings" aria-current={activePage === "settings" ? "page" : undefined} className={accountItem}>
                    <Settings aria-hidden="true" className="h-4 w-4 text-muted-foreground" /> Settings
                  </Link>
                  <div className="my-1 border-t border-border" />
                  <button type="button" role="menuitem" onClick={handleLogout} className={`${accountItem} text-red-700`}>
                    <LogOut aria-hidden="true" className="h-4 w-4" /> Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      {menuOpen && (
        <div ref={menuLayerRef}>
          <div
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
            className="fixed inset-x-0 top-[60px] bottom-0 z-[94] bg-slate-900/30 lg:bg-slate-900/10"
          />
          {/* The Menu panel: the page's own menu (small screens), all pages, Privacy / Terms, log out */}
          <div
            ref={menuPanelRef}
            role="dialog"
            aria-label="Menu"
            tabIndex={-1}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a, button")) setMenuOpen(false);
            }}
            className={`fixed inset-x-0 top-[60px] bottom-0 z-[95] overflow-y-auto overscroll-contain bg-background shadow-xl focus:outline-none sm:left-auto sm:right-4 sm:top-[68px] sm:bottom-auto sm:max-h-[calc(100%-84px)] sm:rounded-2xl sm:border sm:border-border ${
              pageMenu ? "sm:w-[380px] md:w-[640px]" : "sm:w-[440px]"
            }`}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/95 px-4 py-3 backdrop-blur">
              <h2 className="text-lg font-extrabold text-foreground">Menu</h2>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  menuButtonRef.current?.focus();
                }}
                aria-label="Close the menu"
                className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X aria-hidden="true" className="w-5 h-5" />
              </button>
            </div>

            {pageMenu && <div className="border-b border-border p-4">{pageMenu}</div>}

            <div className="space-y-5 p-4">
              {shortcutSections.map((section) => {
                const headingId = `app-menu-${section.title.toLowerCase().replace(/\s+/g, "-")}`;
                return (
                  <section key={section.title} aria-labelledby={headingId}>
                    <h3 id={headingId} className="px-1 pb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      {section.title}
                    </h3>
                    <ul className={`grid gap-1 ${pageMenu ? "md:grid-cols-2" : "sm:grid-cols-2"}`}>
                      {section.items.map(({ id, href, label, text, icon: Icon, badge }) => (
                        <li key={href}>
                          <Link
                            href={href}
                            aria-current={id && activePage === id ? "page" : undefined}
                            className={`flex items-center gap-3 rounded-xl p-2.5 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none ${
                              id && activePage === id ? "bg-muted" : ""
                            }`}
                          >
                            <span className="relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-card text-foreground ring-1 ring-border">
                              <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
                              {badge && badge > 0 ? (
                                <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white ring-2 ring-background">
                                  {badge > 99 ? "99+" : badge}
                                </span>
                              ) : null}
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[14px] font-semibold leading-tight text-foreground">{label}</span>
                              <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">{text}</span>
                            </span>
                            {id && badge && badge > 0 ? <span className="sr-only">{badgeText(id, badge)}</span> : null}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <p className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-[13px]">
                  <Link href="/privacy" className="font-medium text-muted-foreground hover:text-foreground hover:underline">
                    <ShieldCheck aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
                    Privacy Policy
                  </Link>
                  <Link href="/terms" className="font-medium text-muted-foreground hover:text-foreground hover:underline">
                    <FileText aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
                    Terms of Service
                  </Link>
                </p>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:border-red-200 hover:bg-red-50"
                >
                  <LogOut aria-hidden="true" className="h-4 w-4" /> Log out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {!hideBottomNav && (
      // Phone bar at the bottom: the main pages with red counts
      <nav aria-label="Pages" className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-card border-t border-border">
        <div
          className="flex items-stretch justify-around px-1"
          style={{ paddingBottom: "max(0.25rem, env(safe-area-inset-bottom))" }}
        >
          {nav.map(({ id, label, shortLabel, icon: Icon, badge }) => (
            <Link
              key={id}
              href={routeFor(id)}
              aria-current={activePage === id ? "page" : undefined}
              className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-[2px] pb-1.5 pt-2.5 transition-colors ${
                activePage === id ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-x-2 top-0 h-[3px] rounded-b-full ${activePage === id ? "bg-orbit" : "bg-transparent"}`}
              />
              <Icon aria-hidden="true" className="w-5 h-5" strokeWidth={activePage === id ? 2.3 : 1.8} />
              <span className="max-w-full truncate text-[10px] font-medium">{shortLabel ?? label}</span>
              {badge && badge > 0 ? (
                <>
                  <span aria-hidden="true" className="absolute top-1 left-1/2 ml-1 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                    {badge > 99 ? "99+" : badge}
                  </span>
                  <span className="sr-only">{badgeText(id, badge)}</span>
                </>
              ) : null}
            </Link>
          ))}
        </div>
      </nav>
      )}

      {userId && <TermsGate key={userId} userId={userId} />}
    </>
  );
}

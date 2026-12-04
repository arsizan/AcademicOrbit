"use client";

// 10 Nov 2026: Menu button (useRef, ReactNode)
// 3 Dec 2026: useSyncExternalStore (is the screen wide enough for side columns)
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import NotificationBell from "@/components/NotificationBell";
// 16 Nov 2026: new design (the logo is an SVG now; the name has its own piece)
import BrandLogo, { BrandName } from "@/components/BrandLogo";
import TermsGate from "@/components/TermsGate";
import {
  Search,
  Home,
  Users,
  UserPlus,
  MessageSquare,
  User,
  // 10 Nov 2026: Menu button
  Grip,
  X,
  // 16 Nov 2026: new design (tab icons and the account menu)
  Compass,
  Orbit,
  ChevronDown,
  LogOut,
  FolderKanban,
  GraduationCap,
  // 3 Dec 2026: Settings, and the shortcuts in the Menu
  Settings,
  Bell,
  ShieldCheck,
  FileText,
} from "lucide-react";
import { logDev } from "@/lib/log";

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
  // 3 Dec 2026
  | "settings";

type AppNavProps = {
  activePage: ActivePage;
  // 10 Nov 2026: what the page shows behind the Menu button (like Facebook's)
  // on screens narrower than 1024 px, where its side columns are hidden; the
  // feed passes its shortcuts, trending topics and stats.
  // 3 Dec 2026: the Menu button is on every page at every width now, with
  // shortcuts to all pages; this is added above them below 1024 px.
  menu?: ReactNode;
  // 10 Nov 2026: no bottom bar on narrow screens (Messages while a chat is
  // open, so the bar does not cover the message box)
  hideBottomNav?: boolean;
};

// 3 Dec 2026: whether the screen is wide enough for a page's side columns
// (then the Menu leaves them out: they are on the page already).
const WIDE_QUERY = "(min-width: 1024px)";
function subscribeToWidth(onChange: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const isWideNow = () => window.matchMedia(WIDE_QUERY).matches;
const isWideOnServer = () => false;

export default function AppNav({ activePage, menu, hideBottomNav = false }: AppNavProps) {
  const router = useRouter();
  // 10 Nov 2026: Menu button
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuLayerRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  // 3 Dec 2026
  const isWide = useSyncExternalStore(subscribeToWidth, isWideNow, isWideOnServer);
  const pageMenu = menu && !isWide ? menu : null;

  const [userId, setUserId] = useState("");
  const [profilePicUrl, setProfilePicUrl] = useState<string | null>(null);
  const [userInitials, setUserInitials] = useState("U");
  // 16 Nov 2026: the account menu (photo at the right of the bar)
  const [userName, setUserName] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [searchText, setSearchText] = useState("");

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

    // Unread message count: the same numbers the Messages page shows, from
    // one database function (audit RG-18, RG-19). It covers every chat I am
    // in, group chats included, and uses my own last-read time.
    const { data: summaries, error: unreadError } = await supabase.rpc(
      "my_conversation_summaries",
    );

    if (unreadError) {
      logDev("NAV UNREAD MESSAGE COUNT ERROR:", unreadError);
      setUnreadMessageCount(0);
      return;
    }

    // Chats I muted do not count.
    const unreadCount = (
      (summaries || []) as { unread_count: number | string | null; muted?: boolean | null }[]
    ).reduce((total, row) => total + (row.muted ? 0 : Number(row.unread_count) || 0), 0);

    setUnreadMessageCount(unreadCount);
  }, []);

  // Load profile (name + pic) for avatar
  const loadProfile = useCallback(async (currentUserId: string) => {
    const { data: profile } = await supabase
      .from("profiles")
      .select("profile_pic_url, full_name")
      .eq("id", currentUserId)
      .maybeSingle();

    if (profile) {
      setProfilePicUrl(profile.profile_pic_url);
      if (profile.full_name) {
        setUserName(String(profile.full_name).trim()); // 16 Nov 2026: account menu
        const parts = String(profile.full_name).trim().split(/\s+/);
        const initials = (parts[0]?.[0] || "") + (parts[1]?.[0] || "");
        setUserInitials(initials.toUpperCase() || "U");
      }
    }
  }, []);

  // Initial load
 // Initial auth load + auth state listener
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
      // IMPORTANT:
      // Finish the initial auth request BEFORE registering
      // onAuthStateChange.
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

      // IMPORTANT:
      // Never perform Supabase DB calls directly inside
      // the auth callback. Let the callback finish first.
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

  // Realtime count refresh
  useEffect(() => {
    if (!userId) return;

    const refreshCounts = () => loadCounts(userId);

    window.addEventListener("focus", refreshCounts);
    // 9 Nov 2026: AcademicOrbit rename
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
        // 9 Nov 2026: AcademicOrbit rename
        "academicorbit:refresh-nav-counts",
        refreshCounts,
      );
      supabase.removeChannel(channel);
    };
  }, [userId, loadCounts]);

  // 10 Nov 2026: Menu button. An open menu takes the focus (so Tab moves
  // through its links), and closes with Escape (focus back on the button)
  // and with a press anywhere outside it.
  // 3 Dec 2026: it stays open when the window gets wider (it is on every
  // width now; the page's own part simply leaves).
  useEffect(() => {
    if (!menuOpen) return;
    menuPanelRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    // The dimmed backdrop is part of the menu layer and closes it on click.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (menuLayerRef.current?.contains(target) || menuButtonRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    // 3 Dec 2026: no width listener any more (the Menu is on every width)
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [menuOpen]);

  // 16 Nov 2026: the account menu closes with Escape (focus back on its
  // button) and with a press anywhere outside it.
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

  // Up / Down / Home / End move between the account menu's items.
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

  const handleGlobalSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    const value = searchText.trim();
    router.push(value ? `/search?q=${encodeURIComponent(value)}` : "/search");
  };

  // A full page load, so nothing from the signed-in session stays in the
  // app's in-memory page cache; replace(), so Back does not return to it.
  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.replace("/auth/login");
  };

  const nav: {
    id: ActivePage;
    label: string;
    // 16 Nov 2026: the name in the phone's bottom bar, when the full one does not fit
    shortLabel?: string;
    icon: typeof Home;
    badge?: number;
  }[] = [
    // 16 Nov 2026: new icons (a compass for Discover, an orbit for Network)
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

  const routeFor = (id: ActivePage) => (id === "feed" ? "/feed" : `/${id}`);

  // What the red count means, for screen readers ("Requests, 3 pending").
  const badgeText = (id: ActivePage, count: number) =>
    `, ${count} ${id === "messages" ? "unread" : "pending"}`;

  const accountItem =
    "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-muted focus:bg-muted focus:outline-none";

  // 3 Dec 2026: the shortcuts in the Menu (every page, like Facebook's menu)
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
      {/* 16 Nov 2026: new design. One white bar: the logo and search at the
          left, the pages as tabs in the middle (the open page has an amber
          bar under it, like the logo's ring), alerts and the account menu at
          the right. Still 60 px high: other pages count on that. */}
      <nav aria-label="Main" className="sticky top-0 z-50 border-b border-border bg-card">
        {/* 3 Dec 2026: the full width of the screen, as on Facebook (the logo
            at the left edge, the account menu at the right edge), lined up
            with the Feed's side columns */}
        <div
          className="flex items-center gap-2 px-3 sm:gap-3 sm:px-4"
          style={{ height: 60 }}
        >
          {/* 3 Dec 2026: the logo and the search share the left part, the
              account controls the right part, both the same width from 1024 px,
              so the page tabs sit exactly in the middle of the screen. */}
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3 lg:basis-0">
            {/* Logo. A link (not a button) so it can be opened in a new tab; the
                label names it on phones, where the text next to it is hidden. */}
            <Link
              href="/feed"
              // 9 Nov 2026: AcademicOrbit rename
              aria-label="AcademicOrbit home"
              className="flex flex-shrink-0 items-center gap-2"
            >
              <BrandLogo size={34} />
              {/* 3 Dec 2026: from 1536 px (was 1280), so the search keeps its width */}
              <BrandName className="hidden text-[19px] leading-none sm:block lg:hidden 2xl:block" />
            </Link>

            {/* Search */}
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

          {/* Page tabs (desktop). Profile is in the account menu at the right. */}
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
                    // 3 Dec 2026: 12 px labels (was 11): Newsreader's letters are smaller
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

          {/* Right controls */}
          <div className="ml-auto flex flex-shrink-0 items-center gap-1 lg:ml-0 lg:flex-1 lg:basis-0 lg:justify-end">
            {/* 10 Nov 2026: Menu button (nine dots, like Facebook's).
                3 Dec 2026: on every page and at every width */}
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

            <NotificationBell />

            {/* 16 Nov 2026: the account menu (replaces the Logout button and
                the Profile tab). The name includes the initials shown in place
                of a photo, so what is seen is also what is announced (WCAG
                2.5.3). No brackets: checkers skip text inside them. */}
            <div className="relative">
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
                    // Avatar from Supabase Storage: a plain <img> so it does not use
                    // Vercel's image-optimization quota.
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
                  // A link or button in the menu also closes it.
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
                  {/* 3 Dec 2026: the public page and the account settings */}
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

      {/* 10 Nov 2026: the Menu panel. Outside the top bar on purpose: the
          bar's blur would make it the frame for these fixed layers. On
          phones it fills the screen under the top bar; from 640 px it is a
          panel at the right (two columns from 768 px). Above the assistant
          button (z-90), below messages and dialogs (z-100 and up).
          3 Dec 2026: on every page and at every width: shortcuts to all
          pages, Settings and Log out, like Facebook's menu. Below 1024 px the
          page's own part (the Feed's side columns) comes first. */}
      {menuOpen && (
        <div ref={menuLayerRef}>
          <div
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
            className="fixed inset-x-0 top-[60px] bottom-0 z-[94] bg-slate-900/30 lg:bg-slate-900/10"
          />
          <div
            ref={menuPanelRef}
            role="dialog"
            aria-label="Menu"
            tabIndex={-1}
            // A link or button in the menu also closes it.
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a, button")) setMenuOpen(false);
            }}
            // 3 Dec 2026: narrower when it has only the shortcuts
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

            {/* 3 Dec 2026: the page's own part first (below 1024 px), then the shortcuts */}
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

      {/* Mobile bottom nav. Narrow side padding so all seven items fit on a
          360px-wide phone; before, Messages and Profile were pushed off screen. */}
      {/* 10 Nov 2026: left out when the page asks (hideBottomNav) */}
      {!hideBottomNav && (
      // 16 Nov 2026: new design (solid white bar; the open page is ink with
      // an amber bar above it)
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
      {/* 10 Nov 2026: (end of the hideBottomNav condition above) */}

      {/* Older accounts accept the Terms and Privacy Policy once (Phase 5). */}
      {userId && <TermsGate key={userId} userId={userId} />}
    </>
  );
}

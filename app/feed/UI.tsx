
"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import AppNav from "@/components/AppNav";
// 9 Nov 2026: AcademicOrbit rename
import AppSkeleton from "@/components/AppSkeleton";
import PostList from "@/components/posts/PostList";
import { Avatar, formatFileSize, formatLabel } from "@/components/posts/PostParts";
import type { PostActions } from "@/lib/posts/usePostActions";
// 3 Dec 2026: "Are you sure to close this post?"
import { confirmAction } from "@/lib/feedback";
import type { PlatformAuthor, Post } from "@/lib/posts/types";
// 16 Nov 2026: new design (one list of post types, grouped in the composer)
import { POST_TYPES, POST_TYPE_GROUPS, postTypeInfo } from "@/lib/posts/postTypes";
// 3 Dec 2026: the reminder to complete the profile
import ProfileReminder from "@/components/ProfileReminder";
import {
  Search, Upload, Plus, ChevronDown, ChevronRight, X, FileText, BookOpen, Globe, FileQuestion,
  // 16 Nov 2026: new design
  CircleHelp, Database, FolderKanban, GraduationCap, Megaphone, MessageSquare, Orbit, Paperclip, ScrollText, UserPlus, Users,
} from "lucide-react";

// Post types live in lib/posts/types.ts (shared with the Topic page, audit
// RG-24); re-exported so existing imports keep working.
export type {
  Attachment,
  Comment,
  ContentAuthor,
  PaperAccessRequestStatus,
  PlatformAuthor,
  Post,
  Profile,
} from "@/lib/posts/types";

type FeedUIProps = {
  loading: boolean;
  uploading: boolean;
  userId: string;
  fullName: string;
  profilePicUrl: string;
  title: string;
  content: string;
  abstract: string;
  postType: string;
  contentCategory: string;
  visibilityMode: string;
  fullPaperAccessMode: string;
  doi: string;
  keywords: string;
  fullPaperFile: File | null;
  posts: Post[];
  selectedFileNames: string[];
  coAuthorSearch: string;
  authorSuggestions: PlatformAuthor[];
  selectedPlatformAuthors: PlatformAuthor[];
  manualAuthorName: string;
  manualAuthors: string[];
  setTitle: (v: string) => void;
  setContent: (v: string) => void;
  setAbstract: (v: string) => void;
  setPostType: (v: string) => void;
  setContentCategory: (v: string) => void;
  setVisibilityMode: (v: string) => void;
  setFullPaperAccessMode: (v: string) => void;
  setDoi: (v: string) => void;
  setKeywords: (v: string) => void;
  setFiles: (files: File[]) => void;
  setFullPaperFile: (file: File | null) => void;
  setCoAuthorSearch: (v: string) => void;
  setManualAuthorName: (v: string) => void;
  handleAddPlatformAuthor: (profile: PlatformAuthor) => void;
  handleRemovePlatformAuthor: (profileId: string) => void;
  handleAddManualAuthor: () => void;
  handleRemoveManualAuthor: (name: string) => void;
  // 3 Dec 2026: answers whether the post was published (the pop-up closes then)
  handleCreatePost: () => Promise<boolean>;
  /** 3 Dec 2026: empties the editor ("Close" on an unfinished post). */
  handleDiscardPost: () => void;
  /** Comment, save, request, copy link, hide and report (lib/posts/usePostActions). */
  postActions: PostActions;
  handleGoToWorkspace: () => void;
  handleGoToMentorship: () => void;
  handleGoToResearcher: (profileId: string) => void;
  handleGoToRecommendations: (postId: string) => void;

  // "Load more posts" (audit RG-17).
  hasMorePosts?: boolean;
  loadingMorePosts?: boolean;
  handleLoadMorePosts?: () => void;
  // 3 Dec 2026: how complete the profile is, for the reminder
  completion?: { score: number; missing: string[] } | null;
  // 7 Dec 2026: Research Runbook: the editor holds a draft made from this
  // experiment ("Share as post"), and is told when the editor closes.
  sharedExperimentTitle?: string | null;
  onComposerClosed?: () => void;
};

// ─── Constants ───────────────────────────────────────────────────────────────

// 16 Nov 2026: the post types moved to lib/posts/postTypes.ts (one list for
// the composer and the badges). The composer no longer asks for a "content
// category" as well: each type knows its own.

const VISIBILITY_OPTIONS = [
  { label: "Public: everyone can read the full post", value: "public" },
  { label: "Abstract only: readers see the abstract first", value: "abstract_only" },
  { label: "Private: limited visibility", value: "private" },
];

const PAPER_ACCESS_OPTIONS = [
  { label: "Public full paper", value: "public" },
  { label: "Request required for full paper", value: "request_required" },
  { label: "Private full paper", value: "private" },
];

// The shortcuts under the "what are you sharing" box.
const QUICK_TYPES = [
  { value: "preprint", label: "Paper", icon: ScrollText, tone: "text-brand-600" },
  { value: "dataset", label: "Dataset", icon: Database, tone: "text-emerald-600" },
  { value: "question", label: "Question", icon: CircleHelp, tone: "text-orbit" },
  { value: "opportunity", label: "Opportunity", icon: Megaphone, tone: "text-rose-600" },
];

function getPlatformAuthorName(author: PlatformAuthor) {
  // 9 Nov 2026: AcademicOrbit rename
  return author.full_name || author.email?.split("@")[0] || "AcademicOrbit User";
}

// Shared looks of the composer's fields.
const FIELD =
  "w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-foreground transition-colors placeholder:text-muted-foreground focus:border-primary focus:outline-none";
const FIELD_LABEL = "mb-1.5 block text-xs font-semibold text-foreground";

// ─── Main UI ─────────────────────────────────────────────────────────────────

export default function FeedUI({
  loading, uploading, userId, fullName, profilePicUrl,
  title, content, abstract, postType, contentCategory, visibilityMode, fullPaperAccessMode, doi, keywords, fullPaperFile,
  posts, selectedFileNames,
  coAuthorSearch, authorSuggestions, selectedPlatformAuthors, manualAuthorName, manualAuthors,
  setTitle, setContent, setAbstract, setPostType, setContentCategory, setVisibilityMode,
  setFullPaperAccessMode, setDoi, setKeywords, setFiles, setFullPaperFile,
  setCoAuthorSearch, setManualAuthorName,
  handleAddPlatformAuthor, handleRemovePlatformAuthor, handleAddManualAuthor, handleRemoveManualAuthor,
  handleCreatePost, handleDiscardPost, postActions,
  handleGoToWorkspace, handleGoToMentorship, handleGoToResearcher, handleGoToRecommendations,
  hasMorePosts = false, loadingMorePosts = false, handleLoadMorePosts,
  completion = null,
  sharedExperimentTitle = null,
  onComposerClosed,
}: FeedUIProps) {
  const isPaperPost = contentCategory === "research_paper";

  const searchParams = useSearchParams();
  // 3 Dec 2026: /feed?compose=1 (the profile's "Write your first post") opens
  // the editor straight away.
  // 7 Dec 2026: so does /feed?compose=experiment (a workspace's "Share as
  // post", with a draft made from the experiment).
  const [composerOpen, setComposerOpen] = useState(() =>
    ["1", "experiment"].includes(searchParams.get("compose") || ""),
  );
  // 16 Nov 2026: the co-author fields open on request
  const [coAuthorsOpen, setCoAuthorsOpen] = useState(false);
  // Post opened from a shared link (?post=...), highlighted in the list.
  const linkedPostId = searchParams.get("post");

  // ── 3 Dec 2026: the post editor is a pop-up window over the Feed ─────────
  // Closing it with something written asks first ("Are you sure to close
  // this post?": Continue editing / Close). Escape and a click outside it
  // count as closing. The page behind does not scroll while it is open, and
  // the keyboard stays inside it.
  const composerRef = useRef<HTMLDivElement>(null);
  const composerOpenerRef = useRef<HTMLElement | null>(null);
  const askingToCloseRef = useRef(false);
  const composerHasText =
    Boolean(title.trim() || content.trim() || abstract.trim() || doi.trim() || keywords.trim()) ||
    selectedFileNames.length > 0 ||
    Boolean(fullPaperFile) ||
    selectedPlatformAuthors.length > 0 ||
    manualAuthors.length > 0;

  const openComposer = (opener?: HTMLElement | null) => {
    composerOpenerRef.current = opener ?? null;
    setComposerOpen(true);
  };

  const closeComposer = () => {
    setComposerOpen(false);
    setCoAuthorsOpen(false);
    // 7 Dec 2026: also after ?compose=experiment
    if (["1", "experiment"].includes(searchParams.get("compose") || "")) window.history.replaceState(null, "", "/feed");
    onComposerClosed?.();
    composerOpenerRef.current?.focus();
  };

  const requestCloseComposer = async () => {
    if (uploading || askingToCloseRef.current) return;
    if (!composerHasText) {
      closeComposer();
      return;
    }
    askingToCloseRef.current = true;
    const close = await confirmAction({
      title: "Are you sure to close this post?",
      message: "What you have written so far will be lost.",
      confirmLabel: "Close",
      cancelLabel: "Continue editing",
      tone: "danger",
    });
    askingToCloseRef.current = false;
    if (!close) return;
    handleDiscardPost();
    closeComposer();
  };

  const publishFromComposer = async () => {
    if (await handleCreatePost()) closeComposer();
  };

  // While it is open: Escape asks to close, Tab stays inside, the page
  // behind keeps still. (The question dialog handles its own Escape.)
  const requestCloseFromKey = useEffectEvent(() => {
    void requestCloseComposer();
  });
  useEffect(() => {
    // Opened from the address (?compose=1) while the Feed loads: wait for it.
    if (!composerOpen || loading) return;
    const panel = composerRef.current;
    panel?.querySelector<HTMLElement>("#composer-post-type")?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (askingToCloseRef.current) return;
      if (event.key === "Escape") {
        event.preventDefault();
        requestCloseFromKey();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href]"),
      ).filter((element) => !element.hasAttribute("disabled") && element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [composerOpen, loading]);

  // 16 Nov 2026: choosing what the post is also sets its category, and a
  // paper starts as "abstract first, full paper on request" (as before, when
  // the category "Research Paper" was chosen by hand).
  const chooseType = (value: string) => {
    const info = postTypeInfo(value);
    setPostType(info.value);
    if (info.category === contentCategory) return;
    setContentCategory(info.category);
    if (info.category === "research_paper") {
      setVisibilityMode("abstract_only");
      setFullPaperAccessMode("request_required");
    } else {
      setVisibilityMode("public");
      setFullPaperAccessMode("public");
      setFullPaperFile(null);
    }
  };

  // Trending keywords from current posts
  const trendingKeywords = useMemo(() => {
    const counts: Record<string, number> = {};
    posts.forEach((p) => {
      (p.keywords || "").split(/[,;]/).forEach((k) => {
        const tag = k.trim();
        if (tag) counts[tag] = (counts[tag] || 0) + 1;
      });
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([tag, count]) => ({ tag, count }));
  }, [posts]);

  // URL-linked scroll. Only once per linked post: later changes to the list
  // ("Load more posts", new posts arriving) must not pull the page back to it.
  const linkedPostScrolledRef = useRef("");
  useEffect(() => {
    const postId = linkedPostId;
    if (!postId || linkedPostScrolledRef.current === postId) return;
    const t = window.setTimeout(() => {
      const el = document.getElementById(`post-${postId}`);
      if (el) {
        linkedPostScrolledRef.current = postId;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 400);
    return () => window.clearTimeout(t);
  }, [linkedPostId, posts.length]);

  // ── Loading state ─────────────────────────────────────────────────────────
  if (loading) {
    // 9 Nov 2026: AcademicOrbit rename
    return <AppSkeleton activePage="feed" variant="feed" />;
  }

  const typeInfo = postTypeInfo(postType);

  // ── Composer, closed ──────────────────────────────────────────────────────
  // 16 Nov 2026: new design (the box, and four shortcuts under it)
  // 3 Dec 2026: each of them opens the pop-up editor (openComposer), and
  // focus returns to it when the editor closes
  const ComposerStrip = (
    <div className="rounded-2xl border border-border bg-card">
      <div className="flex items-center gap-3 p-3.5 sm:p-4">
        <Avatar name={fullName || "You"} picUrl={profilePicUrl} size="md" />
        <button
          type="button"
          onClick={(event) => openComposer(event.currentTarget)}
          aria-haspopup="dialog"
          className="min-w-0 flex-1 truncate rounded-full bg-muted px-4 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:bg-slate-200"
        >
          Share a research update, paper, dataset or question…
        </button>
        <button
          type="button"
          onClick={(event) => openComposer(event.currentTarget)}
          aria-haspopup="dialog"
          className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-primary text-white transition-colors hover:bg-primary/90"
          aria-label="Create new post"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-3 border-t border-border sm:grid-cols-4">
        {QUICK_TYPES.map(({ value, label, icon: Icon, tone }, index) => (
          <button
            key={value}
            type="button"
            // 3 Dec 2026: opens the pop-up editor with this type chosen
            onClick={(event) => {
              chooseType(value);
              openComposer(event.currentTarget);
            }}
            // Three fit on a phone; the fourth joins from 640 px.
            className={`items-center justify-center gap-2 px-1 py-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground first:rounded-bl-2xl ${
              index === 2 ? "max-sm:rounded-br-2xl" : ""
            } ${index === 3 ? "hidden rounded-br-2xl sm:flex" : "flex"}`}
          >
            <Icon className={`h-[18px] w-[18px] flex-shrink-0 ${tone}`} aria-hidden="true" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );

  // ── Composer, open ────────────────────────────────────────────────────────
  // 16 Nov 2026: new design. One question first ("What are you sharing?");
  // the fields that follow depend on the answer.
  // 3 Dec 2026: in a pop-up window ("Create post"), like other platforms; its
  // title bar and buttons stay in place while the fields scroll.
  const ComposerExpanded = (
    <div
      className="fixed inset-0 z-[100] overflow-y-auto bg-slate-900/45 backdrop-blur-[2px] duration-200 animate-in fade-in motion-reduce:animate-none"
      onMouseDown={(event) => {
        // A press on the dimmed page around the window (not a drag that ends there).
        if (event.target === event.currentTarget) void requestCloseComposer();
      }}
    >
      <div
        className="flex min-h-full items-start justify-center p-3 sm:items-center sm:p-6"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) void requestCloseComposer();
        }}
      >
    <div
      ref={composerRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="composer-heading"
      className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl duration-200 animate-in fade-in zoom-in-95 motion-reduce:animate-none sm:max-h-[calc(100dvh-3rem)]"
    >
      {/* Title bar */}
      <div className="relative flex items-center justify-center border-b border-border px-12 py-3.5">
        <h2 id="composer-heading" className="text-lg font-semibold text-foreground">Create post</h2>
        <button
          type="button"
          onClick={() => void requestCloseComposer()}
          aria-label="Close the post editor"
          className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-slate-200 hover:text-foreground"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
      {/* 7 Dec 2026: Research Runbook: drafted from an experiment */}
      {sharedExperimentTitle !== null && (
        <p className="rounded-xl border border-indigo-100 bg-accent px-3 py-2.5 text-xs leading-relaxed text-indigo-700">
          Drafted from your experiment log
          {sharedExperimentTitle ? <> (<span className="font-semibold">{sharedExperimentTitle}</span>)</> : null}.
          Change anything you like: nothing is posted until you publish it. After that, the experiment log
          links to this post.
        </p>
      )}
      {/* Who is posting */}
      <div className="flex items-center gap-3">
        <Avatar name={fullName || "You"} picUrl={profilePicUrl} size="md" />
        <div>
          <p className="text-sm font-semibold text-foreground">{fullName || "Researcher"}</p>
          <p className="text-xs text-muted-foreground">Publishing as you</p>
        </div>
      </div>

      {/* What it is */}
      <div>
        <label htmlFor="composer-post-type" className={FIELD_LABEL}>What are you sharing?</label>
        <div className="relative">
          <select
            id="composer-post-type"
            value={typeInfo.value}
            onChange={(e) => chooseType(e.target.value)}
            aria-describedby="composer-post-type-hint"
            className={`${FIELD} cursor-pointer appearance-none pr-9 font-medium`}
          >
            {POST_TYPE_GROUPS.map((group) => (
              <optgroup key={group} label={group}>
                {POST_TYPES.filter((type) => type.group === group).map((type) => (
                  <option key={type.value} value={type.value}>{type.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        </div>
        <p id="composer-post-type-hint" className="mt-1.5 text-xs text-muted-foreground">{typeInfo.hint}</p>
      </div>

      {/* Title */}
      <input
        type="text"
        aria-label="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title"
        className={`${FIELD} font-serif text-lg font-semibold placeholder:font-normal`}
      />

      {/* Abstract (for research papers) */}
      {isPaperPost && (
        <textarea
          aria-label="Abstract"
          value={abstract}
          onChange={(e) => setAbstract(e.target.value)}
          placeholder="Abstract (required for papers)…"
          rows={4}
          className={`${FIELD} resize-none leading-relaxed`}
        />
      )}

      {/* Body */}
      <textarea
        aria-label={isPaperPost ? "Body or introduction" : "Post text"}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={isPaperPost ? "Body or introduction (optional)…" : "Share your update, findings or question…"}
        rows={5}
        className={`${FIELD} resize-none leading-relaxed`}
      />

      {/* Topics (for every post) and DOI (for papers) */}
      <div className={`grid grid-cols-1 gap-3 ${isPaperPost ? "sm:grid-cols-2" : ""}`}>
        <div>
          <label htmlFor="composer-keywords" className={FIELD_LABEL}>Topics</label>
          <input
            id="composer-keywords"
            type="text"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="NLP, Bangla, BERT, …"
            className={FIELD}
          />
        </div>
        {isPaperPost && (
          <div>
            <label htmlFor="composer-doi" className={FIELD_LABEL}>DOI (optional)</label>
            <input
              id="composer-doi"
              type="text"
              value={doi}
              onChange={(e) => setDoi(e.target.value)}
              placeholder="10.1234/abcd5678"
              className={`${FIELD} font-mono`}
            />
          </div>
        )}
      </div>

      {/* Visibility + Paper access */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="composer-visibility" className={FIELD_LABEL}>Visibility</label>
          <div className="relative">
            <select
              id="composer-visibility"
              value={visibilityMode}
              onChange={(e) => setVisibilityMode(e.target.value)}
              className={`${FIELD} cursor-pointer appearance-none pr-9`}
            >
              {VISIBILITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          </div>
        </div>
        {isPaperPost && (
          <div>
            <label htmlFor="composer-paper-access" className={FIELD_LABEL}>Full paper access</label>
            <div className="relative">
              <select
                id="composer-paper-access"
                value={fullPaperAccessMode}
                onChange={(e) => setFullPaperAccessMode(e.target.value)}
                className={`${FIELD} cursor-pointer appearance-none pr-9`}
              >
                {PAPER_ACCESS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            </div>
          </div>
        )}
      </div>

      {/* Co-authors */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p id="composer-coauthors" className="text-xs font-semibold text-foreground">
            Co-authors
            {selectedPlatformAuthors.length + manualAuthors.length > 0 && (
              <span className="ml-1.5 font-normal text-muted-foreground">
                ({selectedPlatformAuthors.length + manualAuthors.length})
              </span>
            )}
          </p>
          <button
            type="button"
            onClick={() => setCoAuthorsOpen((open) => !open)}
            aria-expanded={coAuthorsOpen}
            aria-controls="composer-coauthor-fields"
            className="text-xs font-semibold text-primary hover:underline"
          >
            {coAuthorsOpen ? "Done" : "Add co-authors"}
          </button>
        </div>

        {/* Selected platform authors */}
        {selectedPlatformAuthors.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {selectedPlatformAuthors.map((author) => (
              <span key={author.id} className="flex items-center gap-1.5 rounded-full border border-primary/20 bg-accent py-1 pl-1 pr-2.5 text-xs font-medium text-primary">
                <Avatar name={getPlatformAuthorName(author)} picUrl={author.profile_pic_url} size="xs" />
                {getPlatformAuthorName(author)}
                <button
                  type="button"
                  onClick={() => handleRemovePlatformAuthor(author.id)}
                  aria-label={`Remove ${getPlatformAuthorName(author)} from co-authors`}
                  className="ml-0.5 transition-colors hover:text-red-600"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Manual authors */}
        {manualAuthors.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {manualAuthors.map((name) => (
              <span key={name} className="flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                {name}
                <button
                  type="button"
                  onClick={() => handleRemoveManualAuthor(name)}
                  aria-label={`Remove ${name} from co-authors`}
                  className="ml-0.5 transition-colors hover:text-red-600"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}

        {coAuthorsOpen && (
          <div id="composer-coauthor-fields" className="space-y-2">
            {/* 9 Nov 2026: AcademicOrbit rename */}
            {/* Search AcademicOrbit users */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="text"
                // 9 Nov 2026: AcademicOrbit rename
                aria-label="Find co-authors on AcademicOrbit"
                aria-describedby="composer-coauthors"
                value={coAuthorSearch}
                onChange={(e) => setCoAuthorSearch(e.target.value)}
                // 9 Nov 2026: AcademicOrbit rename
                placeholder="Search AcademicOrbit users by name, email or department…"
                className={`${FIELD} pl-10`}
              />
              {authorSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-10 mt-1 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
                  {authorSuggestions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleAddPlatformAuthor(s)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted"
                    >
                      <Avatar name={getPlatformAuthorName(s)} picUrl={s.profile_pic_url} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{getPlatformAuthorName(s)}</p>
                        <p className="truncate text-xs text-muted-foreground">{s.department || s.email}</p>
                      </div>
                      <Plus className="h-4 w-4 flex-shrink-0 text-primary" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Manual author input */}
            <div className="flex gap-2">
              <input
                type="text"
                // 9 Nov 2026: AcademicOrbit rename
                aria-label="Name of a co-author who is not on AcademicOrbit"
                value={manualAuthorName}
                onChange={(e) => setManualAuthorName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddManualAuthor(); } }}
                // 9 Nov 2026: AcademicOrbit rename
                placeholder="Or type the name of someone who is not on AcademicOrbit…"
                className={`${FIELD} min-w-0 flex-1`}
              />
              <button
                type="button"
                onClick={handleAddManualAuthor}
                className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold transition-colors hover:bg-muted"
              >
                Add
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Attachments */}
      <div className="relative flex items-center gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-3 transition-colors hover:border-primary/50 hover:bg-muted/50">
        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Paperclip className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Add files</p>
          <p className="truncate text-xs text-muted-foreground">PDF, images, datasets, code or slides. Drop them here or click.</p>
        </div>
        <input
          type="file"
          multiple
          aria-label="Attach files"
          onChange={(e) => setFiles(Array.from(e.target.files || []))}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </div>

      {selectedFileNames.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedFileNames.map((f, i) => (
            <span key={`${f}-${i}`} className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-accent px-3 py-1.5 text-xs font-medium text-primary">
              <FileText className="h-3 w-3" aria-hidden="true" />
              <span className="max-w-[180px] truncate">{f}</span>
            </span>
          ))}
        </div>
      )}

      {/* Full paper file (papers with restricted access) */}
      {isPaperPost && fullPaperAccessMode !== "public" && (
        <div className="rounded-xl border border-brand-200 bg-brand-50 p-4">
          <div className="mb-2 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-brand-700" aria-hidden="true" />
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-900">Full paper file</p>
          </div>
          <p className="mb-3 text-xs leading-relaxed text-brand-800">
            Upload the restricted full paper. Other people will need to request access to view this file.
          </p>
          <div className="relative">
            <input
              type="file"
              aria-label="Choose the full paper file"
              onChange={(e) => setFullPaperFile(e.target.files?.[0] || null)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <div className="flex items-center gap-3 rounded-xl border border-brand-200 bg-card p-3">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-100">
                <BookOpen className="h-5 w-5 text-brand-700" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                {fullPaperFile ? (
                  <>
                    <p className="truncate text-sm font-semibold text-foreground">{fullPaperFile.name}</p>
                    <p className="text-xs text-muted-foreground">{formatFileSize(fullPaperFile.size)}</p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Click to select the full paper file</p>
                )}
              </div>
              <Upload className="h-4 w-4 flex-shrink-0 text-brand-600" aria-hidden="true" />
            </div>
          </div>
        </div>
      )}

      {/* 3 Dec 2026: end of the scrolling part of the pop-up */}
      </div>

      {/* Footer. 3 Dec 2026: stays at the bottom of the pop-up */}
      <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
        <span className="flex min-w-0 items-center gap-1.5 text-xs capitalize text-muted-foreground">
          <Globe className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
          <span className="truncate">{formatLabel(visibilityMode)}</span>
        </span>
        <div className="flex flex-shrink-0 items-center gap-2">
          <button type="button" onClick={() => void requestCloseComposer()} disabled={uploading} className="rounded-full border border-border px-4 py-2 text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-60">
            Cancel
          </button>
          <button
            type="button"
            disabled={uploading || !title.trim()}
            onClick={() => void publishFromComposer()}
            className="flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {uploading && <div className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
            {uploading ? "Publishing…" : "Publish Post"}
          </button>
        </div>
      </div>
    </div>
      </div>
    </div>
  );

  // ── Left column ───────────────────────────────────────────────────────────
  // 16 Nov 2026: new design. Flat on the page like Facebook's side columns
  // (no cards): who you are, where you can go, what you have done.
  // 3 Dec 2026: a little larger, as on Facebook
  const sideRow =
    "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-slate-200/70";
  const sideIcon = "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-card text-foreground ring-1 ring-border";
  const sideHeading = "px-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground";

  const myPosts = posts.filter((p) => p.user_id === userId).length;
  const savedPosts = posts.filter((p) => p.is_saved).length;
  const coAuthored = posts.filter((p) => p.authors.some((a) => a.profile_id === userId)).length;

  const LeftSidebar = (
    <section aria-label="Your profile and shortcuts" className="space-y-5">
      <div className="space-y-0.5">
        <a href="/profile" className={sideRow}>
          <Avatar name={fullName || "You"} picUrl={profilePicUrl} size="md" />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{fullName || "Researcher"}</span>
            <span className="block text-xs font-normal text-muted-foreground">View your profile</span>
          </span>
        </a>
        <button type="button" onClick={handleGoToWorkspace} className={sideRow}>
          <span className={sideIcon}><FolderKanban className="h-[18px] w-[18px]" aria-hidden="true" /></span>
          Project Workspace
        </button>
        <button type="button" onClick={handleGoToMentorship} className={sideRow}>
          <span className={sideIcon}><GraduationCap className="h-[18px] w-[18px]" aria-hidden="true" /></span>
          Find Mentors
        </button>
        {[
          { label: "Researchers", href: "/researchers", icon: Users },
          { label: "Network", href: "/network", icon: Orbit },
          { label: "Requests", href: "/requests", icon: UserPlus },
          { label: "Messages", href: "/messages", icon: MessageSquare },
        ].map((item) => (
          <a key={item.href} href={item.href} className={sideRow}>
            <span className={sideIcon}><item.icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
            {item.label}
          </a>
        ))}
      </div>

      <div className="border-t border-border pt-4">
        <h2 className={sideHeading}>Your Activity</h2>
        <dl className="mt-2 space-y-0.5">
          {[
            { label: "Posts in your feed", value: posts.length },
            { label: "Your posts", value: myPosts },
            { label: "Saved", value: savedPosts },
            { label: "Co-authored", value: coAuthored },
          ].map(({ label, value }) => (
            <div key={label} className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-sm">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );

  // ── Right column ──────────────────────────────────────────────────────────
  const RightSidebar = (
    <section aria-label="Trending topics and suggestions" className="space-y-5">
      <div>
        <h2 className={sideHeading}>Trending Topics</h2>
        {trendingKeywords.length === 0 ? (
          <p className="mt-2 px-2.5 text-sm leading-relaxed text-muted-foreground">
            No trending topics yet. Add topics to your posts to start one.
          </p>
        ) : (
          <div className="mt-2 space-y-0.5">
            {trendingKeywords.map((t, i) => (
              <a
                key={t.tag}
                href={`/topic?tag=${encodeURIComponent(t.tag)}`}
                className="group flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-200/70"
              >
                <span className="w-4 flex-shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">#{t.tag}</p>
                  <p className="text-xs text-muted-foreground">{t.count} post{t.count > 1 ? "s" : ""}</p>
                </div>
                <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              </a>
            ))}
          </div>
        )}
      </div>

      {/* 3 Dec 2026: search the published literature from the Feed */}
      <form action="/discover" className="border-t border-border px-2.5 pt-4">
        <label htmlFor="feed-discover" className={`${sideHeading} block px-0`}>
          Find papers
        </label>
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-card px-3 py-2.5 ring-1 ring-border focus-within:ring-primary">
          <Search className="h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            id="feed-discover"
            name="q"
            type="search"
            placeholder="Search 250M published works"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          Citations, journal metrics and free PDFs, on Discover.
        </p>
      </form>

      <p className="border-t border-border px-2.5 pt-4 text-xs leading-relaxed text-muted-foreground">
        <a href="/privacy" className="hover:underline">Privacy</a>
        <span aria-hidden="true"> · </span>
        <a href="/terms" className="hover:underline">Terms</a>
        <span aria-hidden="true"> · </span>
        {/* 9 Nov 2026: AcademicOrbit rename */}
        AcademicOrbit
      </p>
    </section>
  );

  // 10 Nov 2026: below 1024 px the two side columns are hidden; the Menu
  // button in the top bar (components/AppNav.tsx) shows them instead, one
  // under the other on phones and side by side from 768 px.
  const SidebarMenu = (
    <div className="grid gap-6 md:grid-cols-2 md:items-start">
      {LeftSidebar}
      {RightSidebar}
    </div>
  );

  // ── Main return ───────────────────────────────────────────────────────────
  return (
    <main className="min-h-screen bg-background">
      {/* 10 Nov 2026: Menu button with the side columns */}
      <AppNav activePage="feed" menu={SidebarMenu} />
      {/* Page title for screen readers; the design has no visible one (RG-32). */}
      <h1 className="sr-only">Feed</h1>

      {/* 16 Nov 2026: new design (flat side columns)
          3 Dec 2026: like Facebook, the side columns sit at the left and
          right edges of the screen and the middle column is wider */}
      <div className="px-3 py-5 pb-24 sm:px-4 lg:pb-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)_240px] xl:grid-cols-[300px_minmax(0,1fr)_300px] 2xl:grid-cols-[360px_minmax(0,1fr)_360px]">
          {/* Left */}
          <div className="hidden lg:block">
            <div className="sticky top-[76px] max-h-[calc(100vh-92px)] overflow-y-auto [&::-webkit-scrollbar]:hidden">
              {LeftSidebar}
            </div>
          </div>

          {/* Center */}
          <section className="mx-auto w-full min-w-0 max-w-[760px] space-y-4">
            {/* 3 Dec 2026: an incomplete profile gets a reminder (a card here on
                phones and tablets; on wide screens at the top of the right column) */}
            {completion && <ProfileReminder score={completion.score} missing={completion.missing} className="lg:hidden" />}
            {/* 3 Dec 2026: the box stays; the editor opens over the page */}
            {ComposerStrip}
            {composerOpen && ComposerExpanded}

            {posts.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-12 text-center">
                <FileQuestion className="mx-auto mb-3 h-12 w-12 text-muted-foreground/40" aria-hidden="true" />
                <p className="font-serif text-lg font-semibold text-foreground">No posts in your feed yet</p>
                <p className="mt-1 text-sm text-muted-foreground">Be the first to share research with your community.</p>
              </div>
            ) : (
              <PostList
                posts={posts}
                userId={userId}
                fullName={fullName}
                profilePicUrl={profilePicUrl}
                actions={postActions}
                linkedPostId={linkedPostId}
                onGoToResearcher={handleGoToResearcher}
                onGoToRecommendations={handleGoToRecommendations}
              />
            )}

            {hasMorePosts && handleLoadMorePosts && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleLoadMorePosts}
                  disabled={loadingMorePosts}
                  className="rounded-full border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loadingMorePosts ? "Loading…" : "Load more posts"}
                </button>
              </div>
            )}
          </section>

          {/* Right */}
          <div className="hidden lg:block">
            <div className="sticky top-[76px] max-h-[calc(100vh-92px)] overflow-y-auto [&::-webkit-scrollbar]:hidden">
              {/* 3 Dec 2026: the profile reminder pops up here, above the topics */}
              {completion && (
                <ProfileReminder score={completion.score} missing={completion.missing} className="mb-6 hidden lg:block" />
              )}
              {RightSidebar}
            </div>
          </div>
        </div>
      </div>

    </main>
  );
}

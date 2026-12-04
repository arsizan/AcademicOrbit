"use client";

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import {
  Bookmark,
  ChevronDown,
  EyeOff,
  Flag,
  Link2,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Send,
  Users,
  X,
  // 16 Nov 2026: new design (icon-only actions under a post)
  Compass,
  FileLock2,
  // 3 Dec 2026: who can read a post
  FileText,
  Globe,
  Handshake,
  Share2,
  UserRound,
  // 3 Dec 2026: preview pictures (owner menu)
  Images,
  Loader2,
} from "lucide-react";
import FileViewerModal, { type ViewerFile } from "@/components/FileViewerModal";
import ProfileHoverCard from "@/components/ProfileHoverCard";
import type { PostActions } from "@/lib/posts/usePostActions";
import type { Attachment, Post } from "@/lib/posts/types";
// 3 Dec 2026: which files preview pictures can be made from
import { attachmentPreviewSources } from "@/lib/posts/savePreviews";
import {
  AttachmentPreview,
  Avatar,
  // 3 Dec 2026: "Show more" texts and co-authors without an account
  ClampedText,
  NoAccountName,
  // 3 Dec 2026: preview pictures made from the files
  PostPreviews,
  previewToViewerFile,
  TypeBadge,
  attachmentToViewerFile,
  formatPostTime,
  getAuthorName,
} from "./PostParts";

type PostListProps = {
  posts: Post[];
  userId: string;
  fullName: string;
  profilePicUrl: string;
  actions: PostActions;
  /** Post opened from a link (?post=), highlighted. */
  linkedPostId?: string | null;
  /** Tag of the topic page, highlighted among a post's tags. */
  activeTag?: string;
  onGoToResearcher: (profileId: string) => void;
  onGoToRecommendations: (postId: string) => void;
};

// 16 Nov 2026: one icon-only action under a post. `label` is what the button
// does (read by screen readers, shown on hover); the number next to the icon
// is announced with it ("Discuss, 3 comments").
function IconAction({
  label,
  count = 0,
  countLabel = "",
  onClick,
  disabled = false,
  pressed,
  expanded,
  className,
  children,
}: {
  label: string;
  count?: number;
  countLabel?: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  expanded?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const name = count > 0 && countLabel ? `${label}, ${count} ${countLabel}` : label;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={name}
      title={name}
      aria-pressed={pressed}
      aria-expanded={expanded}
      className={`inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium tabular-nums transition-colors ${
        className ?? "text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-60"
      }`}
    >
      {children}
      {count > 0 && <span aria-hidden="true">{count}</span>}
    </button>
  );
}

/**
 * Post cards with their menus, comments, request forms, file viewer and the
 * report form. Shared by the Feed and Topic pages (audit RG-24).
 */
export default function PostList({
  posts,
  userId,
  fullName,
  profilePicUrl,
  actions,
  linkedPostId = null,
  activeTag = "",
  onGoToResearcher,
  onGoToRecommendations,
}: PostListProps) {
  const {
    commentDrafts,
    setCommentDrafts,
    commentingPostId,
    savingPostId,
    openRequestPostId,
    setOpenRequestPostId,
    requestDrafts,
    setRequestDrafts,
    requestingPostId,
    paperAccessRequestDrafts,
    setPaperAccessRequestDrafts,
    openPaperAccessPostId,
    setOpenPaperAccessPostId,
    paperAccessRequestingPostId,
    handleCreateComment,
    handleToggleSave,
    handleSendCollaborationRequest,
    handleRequestFullPaperAccess,
    handleCopyPostLink,
    handleHidePost,
    handleReportPost,
    // 3 Dec 2026
    makingPreviewsPostId,
    handleMakePreviews,
    handleRemovePreviews,
  } = actions;

  const [viewerFiles, setViewerFiles] = useState<ViewerFile[]>([]);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [openPostMenuId, setOpenPostMenuId] = useState<string | null>(null);
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  // 3 Dec 2026: long texts fold inside ClampedText ("Show more")

  const [reportingPost, setReportingPost] = useState<Post | null>(null);
  const [reportReason, setReportReason] = useState("spam");
  const [reportDetails, setReportDetails] = useState("");

  const openFileViewer = (attachments: Attachment[], attachmentId: string) => {
    const files = attachments.filter((att) => Boolean(att.file_url)).map(attachmentToViewerFile);
    const index = files.findIndex((file) => file.id === attachmentId);
    if (files.length === 0 || index < 0) return;
    setViewerFiles(files);
    setViewerIndex(index);
  };

  // 3 Dec 2026: the preview pictures open large in the same viewer.
  const openPreviewViewer = (post: Post, index: number) => {
    const files = (post.previews || []).slice(0, 4).map((preview, i) => previewToViewerFile(preview, post.attachments, i));
    if (files.length === 0) return;
    setViewerFiles(files);
    setViewerIndex(Math.min(index, files.length - 1));
  };

  // Opened with the keyboard: move focus into the menu once it is shown.
  const focusFirstMenuItemRef = useRef(false);
  // The "Post options" button of the open menu. Focus goes back to it after
  // a menu action, so keyboard users do not land at the top of the page.
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);

  const focusMenuButton = () => {
    const trigger = menuTriggerRef.current;
    if (trigger?.isConnected) trigger.focus();
  };

  const closeReportForm = () => {
    setReportingPost(null);
    focusMenuButton();
  };

  // Arrow keys, Home and End move between the menu items; Escape closes the
  // menu and puts focus back on its button (RG-32).
  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      const trigger = event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
        'button[aria-haspopup="menu"]',
      );
      setOpenPostMenuId(null);
      trigger?.focus();
      return;
    }

    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    if (items.length === 0) return;

    const current = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (event.key === "ArrowDown") next = current < 0 ? 0 : (current + 1) % items.length;
    else if (event.key === "ArrowUp") next = current <= 0 ? items.length - 1 : current - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;

    if (next >= 0) {
      event.preventDefault();
      items[next].focus();
    }
  };

  // Close the post menu on any click elsewhere, or with Escape.
  useEffect(() => {
    if (!openPostMenuId) return;
    const close = () => setOpenPostMenuId(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openPostMenuId]);

  // Escape closes the report form.
  useEffect(() => {
    if (!reportingPost) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setReportingPost(null);
      const trigger = menuTriggerRef.current;
      if (trigger?.isConnected) trigger.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reportingPost]);

  const toggleComments = (postId: string) =>
    setExpandedComments((p) => ({ ...p, [postId]: !p[postId] }));

  const renderPost = (post: Post) => {
    const isLinked = linkedPostId === post.id;
    const isOwnPost = post.user_id === userId;
    const authorName = post.profiles?.full_name || post.profiles?.email?.split("@")[0] || "Researcher";
    const authorDept = post.profiles?.department || "";
    const isAbstractOnly = post.visibility_mode === "abstract_only" && !isOwnPost && !post.has_full_paper_access;
    const tags = (post.keywords || "").split(/[,;]/).map((k) => k.trim()).filter(Boolean);
    const commentsOpen = !!expandedComments[post.id];
    const menuOpen = openPostMenuId === post.id;
    const commentInputId = `comment-input-${post.id}`;
    // 3 Dec 2026: preview pictures, and whether the author can make or remove them
    const previews = post.previews || [];
    const makingPreviews = makingPreviewsPostId === post.id;
    const canMakePreviews = isOwnPost && previews.length === 0 && attachmentPreviewSources(post.attachments).length > 0;
    const canRemovePreviews = isOwnPost && previews.length > 0;

    // 16 Nov 2026: new design. A post is a flat white sheet: who and when,
    // the kind of post as a small label, the title in the serif, the text, and
    // one row of icon-only actions (no words, like other social apps; each
    // button says what it does to screen readers and on hover).
    const postText = !isAbstractOnly ? post.content || "" : "";
    const paperOnRequest =
      !isOwnPost && post.content_category === "research_paper" && post.full_paper_access_mode === "request_required";
    const paperStatus = post.paper_access_request_status;
    const commentCount = post.comments.length;

    return (
      <article
        key={post.id}
        id={`post-${post.id}`}
        aria-label={post.title || "Untitled post"}
        // 3 Dec 2026: a larger card with more room (wider Feed column)
        className={`bg-card rounded-2xl border shadow-[0_1px_2px_rgba(15,26,51,0.05)] transition-colors ${
          isLinked ? "border-primary/50 ring-2 ring-primary/15" : "border-border"
        }`}
      >
        {/* Header */}
        <div className="px-4 pt-4 sm:px-6 sm:pt-5 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* A mouse shortcut: the name button next to it opens the same
                profile, so keyboards and screen readers get one stop, not two. */}
            <button
              type="button"
              onClick={() => post.user_id && onGoToResearcher(post.user_id)}
              className="flex-shrink-0 rounded-full"
              tabIndex={-1}
              aria-hidden="true"
            >
              <Avatar name={authorName} picUrl={post.profiles?.profile_pic_url} size="card" />
            </button>
            <div className="min-w-0">
              <ProfileHoverCard
                profileId={post.user_id || ""}
                fullName={post.profiles?.full_name || null}
                email={post.profiles?.email || null}
                department={post.profiles?.department || null}
                profilePicUrl={post.profiles?.profile_pic_url || null}
                subtitle={
                  post.content_category === "research_paper"
                    ? "This researcher published a research paper. View profile for skills, interests, and recent academic activity."
                    : "View this researcher's academic profile, skills, interests, and recent posts."
                }
                onViewProfile={onGoToResearcher}
              >
                <button
                  type="button"
                  onClick={() => post.user_id && onGoToResearcher(post.user_id)}
                  className="text-[16px] font-semibold leading-tight text-foreground hover:underline"
                >
                  {authorName}
                </button>
              </ProfileHoverCard>
              {/* 3 Dec 2026: who can read it, as an icon (like Facebook's globe) */}
              <p className="mt-1 flex items-center gap-1.5 truncate text-[13px] text-muted-foreground">
                <span className="truncate">
                  {authorDept ? `${authorDept} · ` : ""}
                  {formatPostTime(post.created_at)}
                </span>
                <span aria-hidden="true">·</span>
                {(() => {
                  const [Icon, name] =
                    post.visibility_mode === "private"
                      ? [Lock, "Private"]
                      : post.visibility_mode === "abstract_only"
                        ? [FileText, "Abstract only"]
                        : [Globe, "Public"];
                  return (
                    <span title={name} className="inline-flex flex-shrink-0">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">{name}</span>
                    </span>
                  );
                })()}
              </p>
            </div>
          </div>

          {/* Post menu */}
          <div className="relative flex-shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                // detail is 0 when Enter or Space "clicked" the button.
                focusFirstMenuItemRef.current = e.detail === 0 && !menuOpen;
                menuTriggerRef.current = e.currentTarget;
                setOpenPostMenuId((cur) => (cur === post.id ? null : post.id));
              }}
              className="p-2 hover:bg-muted rounded-full transition-colors text-muted-foreground hover:text-foreground"
              aria-label="Post options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <MoreHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
            {menuOpen && (
              <div
                role="menu"
                aria-label="Post options"
                tabIndex={-1}
                ref={(element) => {
                  if (element && focusFirstMenuItemRef.current) {
                    focusFirstMenuItemRef.current = false;
                    element.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={handleMenuKeyDown}
                className="absolute right-0 top-full mt-1 z-20 w-52 bg-card border border-border rounded-xl shadow-xl overflow-hidden py-1 focus:outline-none"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { focusMenuButton(); setOpenPostMenuId(null); handleCopyPostLink(post); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-foreground hover:bg-muted focus:bg-muted focus:outline-none transition-colors"
                >
                  <Link2 className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Copy post link
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { onGoToRecommendations(post.id); setOpenPostMenuId(null); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-foreground hover:bg-muted focus:bg-muted focus:outline-none transition-colors"
                >
                  <Compass className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Similar research
                </button>
                {/* 3 Dec 2026: the author makes preview pictures for an older
                    post, or takes them off */}
                {(canMakePreviews || canRemovePreviews) && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={Boolean(makingPreviewsPostId)}
                    onClick={() => {
                      focusMenuButton();
                      setOpenPostMenuId(null);
                      if (canMakePreviews) handleMakePreviews(post);
                      else handleRemovePreviews(post);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-foreground hover:bg-muted focus:bg-muted focus:outline-none transition-colors disabled:opacity-50"
                  >
                    <Images className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                    {canMakePreviews ? "Make preview pictures" : "Remove preview pictures"}
                  </button>
                )}
                {!isOwnPost && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { focusMenuButton(); setOpenPostMenuId(null); handleHidePost(post); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-foreground hover:bg-muted focus:bg-muted focus:outline-none transition-colors"
                    >
                      <EyeOff className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Hide from feed
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setReportingPost(post);
                        setReportReason("spam");
                        setReportDetails("");
                        setOpenPostMenuId(null);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-700 hover:bg-red-50 focus:bg-red-50 focus:outline-none transition-colors"
                    >
                      <Flag className="w-4 h-4" aria-hidden="true" /> Report post
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Kind of post, title, co-authors, text */}
        <div className="px-4 pb-4 pt-4 sm:px-6">
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <TypeBadge postType={post.post_type} />
            {post.doi && (
              <span className="font-mono text-[11px] text-muted-foreground">DOI: {post.doi}</span>
            )}
          </div>

          <h2 className="font-serif text-[22px] font-semibold leading-snug tracking-tight text-foreground sm:text-[25px] sm:leading-[1.25]">
            {post.title || "Untitled post"}
          </h2>

          {/* 3 Dec 2026: co-authors with an account open a profile card (on
              hover or keyboard focus) and their profile (on a click); the
              others say they have no account */}
          {post.authors.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[14px] text-muted-foreground">
              <Users className="mr-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
              <span className="mr-0.5">Co-authors:</span>
              {post.authors.map((author, index) => {
                const name = getAuthorName(author);
                const memberId = author.profile_id && author.profile ? author.profile_id : null;
                return (
                  <span key={author.id} className="inline-flex items-center">
                    {memberId && author.profile ? (
                      <ProfileHoverCard
                        profileId={memberId}
                        fullName={author.profile.full_name}
                        email={author.profile.email}
                        department={author.profile.department}
                        profilePicUrl={author.profile.profile_pic_url}
                        subtitle="Co-author of this post. View the profile for skills, interests and recent work."
                        onViewProfile={onGoToResearcher}
                      >
                        <button
                          type="button"
                          onClick={() => onGoToResearcher(memberId)}
                          className="font-medium text-foreground transition-colors hover:text-primary hover:underline"
                        >
                          {name}
                        </button>
                      </ProfileHoverCard>
                    ) : (
                      <NoAccountName name={name} />
                    )}
                    {index < post.authors.length - 1 && <span aria-hidden="true">,</span>}
                  </span>
                );
              })}
            </div>
          )}

          {post.abstract && (
            // 3 Dec 2026: the abstract on a paper-coloured panel, first two
            // lines and "Show more"
            <div className="mt-4 rounded-r-xl border-l-[3px] border-orbit bg-background px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Abstract</p>
              <ClampedText
                text={post.abstract}
                lines={2}
                className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-foreground sm:text-[16px] sm:leading-[1.7]"
              />
            </div>
          )}

          {postText && (
            // 3 Dec 2026: the same "Show more" as the abstract, after six lines
            <div className="mt-3.5">
              <ClampedText
                text={postText}
                lines={6}
                className="whitespace-pre-wrap text-[15px] leading-relaxed text-foreground sm:text-[16px] sm:leading-[1.7]"
              />
            </div>
          )}

          {/* Tags open the topic page */}
          {tags.length > 0 && (
            // 3 Dec 2026: plain clickable words again (no round boxes)
            <div className="mt-3.5 flex flex-wrap gap-x-3 gap-y-1">
              {tags.map((tag) => {
                const isActive = Boolean(activeTag) && tag.toLowerCase() === activeTag.toLowerCase();
                return (
                  <a
                    key={tag}
                    href={`/topic?tag=${encodeURIComponent(tag)}`}
                    aria-current={isActive ? "page" : undefined}
                    className={`text-[14px] font-medium transition-colors ${
                      isActive
                        ? "rounded-md bg-primary px-1.5 text-white"
                        : "text-primary hover:underline"
                    }`}
                  >
                    <span aria-hidden="true">#</span>
                    {tag}
                  </a>
                );
              })}
            </div>
          )}

          {/* 3 Dec 2026: preview pictures made from the files */}
          {makingPreviews ? (
            <p role="status" className="mt-5 flex items-center gap-2 rounded-xl border border-dashed border-border bg-background px-4 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Working on the preview pictures…
            </p>
          ) : (
            <PostPreviews
              previews={previews}
              attachments={post.attachments}
              onOpen={(index) => openPreviewViewer(post, index)}
            />
          )}

          {/* Attachments */}
          {post.attachments.length > 0 && (
            <div className="mt-5 space-y-2.5">
              {post.attachments.map((att) => (
                <AttachmentPreview
                  key={att.id}
                  att={att}
                  onOpen={() => openFileViewer(post.attachments, att.id)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Actions: icons only. The number next to an icon is the count. */}
        <div className="flex items-center gap-1 border-t border-border px-2 py-1.5 sm:px-4">
          <IconAction
            label={post.is_saved ? "Remove from saved" : "Save post"}
            count={post.save_count}
            countLabel="saved"
            onClick={() => handleToggleSave(post)}
            disabled={savingPostId === post.id}
            pressed={post.is_saved}
            className={post.is_saved ? "text-orbit-ink hover:bg-orbit-soft" : undefined}
          >
            <Bookmark className={`h-[18px] w-[18px] ${post.is_saved ? "fill-current" : ""}`} aria-hidden="true" />
          </IconAction>

          <IconAction
            label="Discuss"
            count={commentCount}
            countLabel={commentCount === 1 ? "comment" : "comments"}
            onClick={() => toggleComments(post.id)}
            expanded={commentsOpen}
            className={commentsOpen ? "bg-accent text-primary" : undefined}
          >
            <MessageCircle className="h-[18px] w-[18px]" aria-hidden="true" />
          </IconAction>

          {isOwnPost ? (
            post.request_count > 0 && (
              <span
                className="inline-flex h-9 items-center gap-1.5 px-2.5 text-[13px] font-medium tabular-nums text-muted-foreground"
                title="Collaboration requests"
              >
                <Handshake className="h-[18px] w-[18px]" aria-hidden="true" />
                <span className="sr-only">Collaboration requests:</span>
                {post.request_count}
              </span>
            )
          ) : (
            <IconAction
              label={post.has_requested ? "Collaboration requested" : "Ask to collaborate"}
              count={post.request_count}
              countLabel={post.request_count === 1 ? "request" : "requests"}
              onClick={() => setOpenRequestPostId((cur) => (cur === post.id ? null : post.id))}
              disabled={post.has_requested}
              expanded={openRequestPostId === post.id}
              className={
                post.has_requested
                  ? "text-emerald-700 cursor-not-allowed"
                  : openRequestPostId === post.id
                    ? "bg-accent text-primary"
                    : undefined
              }
            >
              <Handshake className="h-[18px] w-[18px]" aria-hidden="true" />
            </IconAction>
          )}

          {paperOnRequest && (
            <IconAction
              label={
                paperStatus === "approved"
                  ? "Full paper: access granted"
                  : paperStatus === "pending"
                    ? "Full paper: request pending"
                    : paperStatus === "rejected"
                      ? "Full paper: request declined"
                      : "Request the full paper"
              }
              onClick={() => setOpenPaperAccessPostId((cur) => (cur === post.id ? null : post.id))}
              disabled={Boolean(paperStatus)}
              expanded={openPaperAccessPostId === post.id}
              className={
                paperStatus === "approved"
                  ? "text-emerald-700"
                  : paperStatus === "pending"
                    ? "text-orbit-ink"
                    : paperStatus === "rejected"
                      ? "text-red-700"
                      : openPaperAccessPostId === post.id
                        ? "bg-accent text-primary"
                        : undefined
              }
            >
              <FileLock2 className="h-[18px] w-[18px]" aria-hidden="true" />
            </IconAction>
          )}

          <span className="flex-1" />

          {!isOwnPost && (
            <IconAction
              label={`View ${authorName}'s profile`}
              onClick={() => post.user_id && onGoToResearcher(post.user_id)}
            >
              <UserRound className="h-[18px] w-[18px]" aria-hidden="true" />
            </IconAction>
          )}

          <IconAction label="Copy link to this post" onClick={() => handleCopyPostLink(post)}>
            <Share2 className="h-[18px] w-[18px]" aria-hidden="true" />
          </IconAction>
        </div>

        {/* Collaboration request drawer */}
        {openRequestPostId === post.id && (
          <div className="mx-4 mb-3 mt-1 p-4 rounded-xl border border-primary/20 bg-accent/60 space-y-2 sm:mx-5">
            <label htmlFor={`collab-message-${post.id}`} className="block text-xs font-bold text-foreground">
              Send a collaboration message
            </label>
            <textarea
              id={`collab-message-${post.id}`}
              value={requestDrafts[post.id] || ""}
              onChange={(e) => setRequestDrafts((p) => ({ ...p, [post.id]: e.target.value }))}
              placeholder="Briefly describe your interest, your background, and how you'd like to collaborate…"
              rows={3}
              className="w-full px-3 py-2 text-sm bg-card rounded-xl border border-border focus:border-primary focus:outline-none transition-all resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpenRequestPostId(null)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-muted transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSendCollaborationRequest(post)}
                disabled={requestingPostId === post.id}
                className="px-4 py-1.5 text-xs font-bold rounded-lg bg-primary text-white hover:bg-primary/90 transition-colors disabled:opacity-40 flex items-center gap-1.5"
              >
                <Send className="w-3 h-3" aria-hidden="true" />
                {requestingPostId === post.id ? "Sending…" : "Send Request"}
              </button>
            </div>
          </div>
        )}

        {/* Paper access drawer */}
        {openPaperAccessPostId === post.id && (
          <div className="mx-4 mb-3 mt-1 p-4 rounded-xl border border-amber-200 bg-orbit-soft space-y-2 sm:mx-5">
            <label
              htmlFor={`paper-access-reason-${post.id}`}
              className="text-xs font-bold text-amber-900 flex items-center gap-1.5"
            >
              <Lock className="w-3 h-3" aria-hidden="true" /> Request full paper access
            </label>
            <textarea
              id={`paper-access-reason-${post.id}`}
              value={paperAccessRequestDrafts[post.id] || ""}
              onChange={(e) => setPaperAccessRequestDrafts((p) => ({ ...p, [post.id]: e.target.value }))}
              placeholder="Why do you need the full paper? (research purpose, citation, peer review, etc.)"
              rows={3}
              className="w-full px-3 py-2 text-sm bg-card rounded-xl border border-amber-200 focus:border-amber-400 focus:outline-none transition-all resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpenPaperAccessPostId(null)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border hover:bg-muted transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleRequestFullPaperAccess(post)}
                disabled={paperAccessRequestingPostId === post.id}
                // 16 Nov 2026: darker amber (white text reads at 5.8:1)
                className="px-4 py-1.5 text-xs font-bold rounded-lg bg-orbit-ink text-white hover:opacity-90 transition-opacity disabled:opacity-40 flex items-center gap-1.5"
              >
                <Send className="w-3 h-3" aria-hidden="true" />
                {paperAccessRequestingPostId === post.id ? "Sending…" : "Request Access"}
              </button>
            </div>
          </div>
        )}

        {/* Comments */}
        {commentsOpen && (
          <div className="border-t border-border bg-muted/40 rounded-b-2xl">
            <div className="px-4 py-4 space-y-3 sm:px-5">
              {post.comments.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-2">No discussions yet. Be the first to comment.</p>
              ) : (
                post.comments.map((c) => {
                  const cname = c.profiles?.full_name || c.profiles?.email?.split("@")[0] || "Researcher";
                  return (
                    <div key={c.id} className="flex items-start gap-3">
                      <Avatar name={cname} picUrl={c.profiles?.profile_pic_url} size="sm" />
                      <div className="flex-1 min-w-0 bg-card rounded-2xl rounded-tl-sm px-4 py-2.5 border border-border">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className="text-[13px] font-semibold text-foreground">{cname}</span>
                          <span className="text-[10px] text-muted-foreground">{formatPostTime(c.created_at)}</span>
                        </div>
                        <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{c.comment_text}</p>
                      </div>
                    </div>
                  );
                })
              )}

              {/* Comment input */}
              <div className="flex items-center gap-3 pt-1">
                <Avatar name={fullName || "You"} picUrl={profilePicUrl} size="sm" />
                <div className="flex-1 flex items-center gap-2">
                  <label htmlFor={commentInputId} className="sr-only">
                    Add a discussion comment
                  </label>
                  <input
                    id={commentInputId}
                    type="text"
                    value={commentDrafts[post.id] || ""}
                    onChange={(e) => setCommentDrafts((p) => ({ ...p, [post.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if ((commentDrafts[post.id] || "").trim()) handleCreateComment(post.id);
                      }
                    }}
                    placeholder="Add a discussion comment…"
                    className="flex-1 min-w-0 px-4 py-2.5 text-sm bg-card rounded-full border border-border focus:border-primary focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    disabled={commentingPostId === post.id || !(commentDrafts[post.id] || "").trim()}
                    onClick={() => handleCreateComment(post.id)}
                    className="w-10 h-10 flex-shrink-0 rounded-full bg-primary text-white flex items-center justify-center hover:bg-primary/90 transition-colors disabled:opacity-40"
                    aria-label="Post comment"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <>
      {posts.map(renderPost)}

      <FileViewerModal
        open={viewerFiles.length > 0}
        files={viewerFiles}
        currentIndex={viewerIndex}
        onChangeIndex={setViewerIndex}
        onClose={() => {
          setViewerFiles([]);
          setViewerIndex(0);
        }}
      />

      {/* Report form */}
      {reportingPost && (
        <>
          <div
            className="fixed inset-0 m-0 bg-black/40 backdrop-blur-sm z-40"
            onClick={closeReportForm}
            aria-hidden="true"
          />
          <div className="fixed inset-0 m-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="report-post-title"
              className="bg-card rounded-2xl border border-border shadow-2xl w-full max-w-md pointer-events-auto"
            >
              <div className="flex items-center justify-between p-5 border-b border-border">
                <div className="flex items-center gap-2">
                  <Flag className="w-4 h-4 text-red-500" aria-hidden="true" />
                  <h3 id="report-post-title" className="text-base font-bold text-foreground">Report this post</h3>
                </div>
                <button
                  type="button"
                  onClick={closeReportForm}
                  className="p-2 rounded-xl hover:bg-muted transition-colors"
                  aria-label="Close report form"
                >
                  <X className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div>
                  <label htmlFor="report-reason" className="block text-sm font-semibold text-foreground mb-1.5">Reason</label>
                  <div className="relative">
                    <select
                      id="report-reason"
                      // Focus moves into the dialog when it opens.
                      autoFocus
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      className="w-full appearance-none pl-4 pr-8 py-2.5 text-sm bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none cursor-pointer"
                    >
                      <option value="spam">Spam or misleading</option>
                      <option value="plagiarism">Plagiarism / academic misconduct</option>
                      <option value="harassment">Harassment or abuse</option>
                      <option value="off_topic">Off-topic or low quality</option>
                      <option value="copyright">Copyright infringement</option>
                      <option value="other">Other</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden="true" />
                  </div>
                </div>
                <div>
                  <label htmlFor="report-details" className="block text-sm font-semibold text-foreground mb-1.5">Details (optional)</label>
                  <textarea
                    id="report-details"
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    rows={4}
                    placeholder="Add any context that will help our team review this report…"
                    className="w-full px-4 py-3 text-sm bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none resize-none transition-all"
                  />
                </div>
                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    onClick={closeReportForm}
                    className="flex-1 py-2.5 rounded-xl border border-border text-sm font-semibold hover:bg-muted transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const p = reportingPost;
                      await handleReportPost(p, reportReason, reportDetails);
                      closeReportForm();
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-700 transition-colors flex items-center justify-center gap-2"
                  >
                    <Flag className="w-4 h-4" aria-hidden="true" /> Submit Report
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}

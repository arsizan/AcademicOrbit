"use client";

// What a reader can do on a post card: comment, save, ask to collaborate, ask for the full paper, copy
// the link, hide, report, and (author) make / remove preview pictures. Shared by the Feed, Profile and
// Topic pages; PostList's buttons call these.

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { createNotification } from "@/lib/notifications";
import { confirmAction, friendlyError, notify, showCopyDialog } from "@/lib/feedback";
import { logDev } from "@/lib/log";
import type { Post } from "./types";
import { attachmentPreviewSources, makeAndSavePreviews, type PreviewSource } from "./savePreviews";
import { PUBLIC_BUCKET_NAME } from "./loadPosts";

/**
 * userId / fullName = the reader; posts = the page's posts; refresh = reloads that page's posts.
 * Returns the form state and every handler.
 */
export function usePostActions({
  userId,
  fullName,
  posts,
  refresh,
}: {
  userId: string;
  fullName: string;
  posts: Post[];
  refresh: () => Promise<void>;
}) {
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentingPostId, setCommentingPostId] = useState<string | null>(null);

  const [savingPostId, setSavingPostId] = useState<string | null>(null);

  const [openRequestPostId, setOpenRequestPostId] = useState<string | null>(null);
  const [requestDrafts, setRequestDrafts] = useState<Record<string, string>>({});
  const [requestingPostId, setRequestingPostId] = useState<string | null>(null);

  const [paperAccessRequestDrafts, setPaperAccessRequestDrafts] = useState<
    Record<string, string>
  >({});
  const [openPaperAccessPostId, setOpenPaperAccessPostId] = useState<string | null>(null);
  const [paperAccessRequestingPostId, setPaperAccessRequestingPostId] = useState<
    string | null
  >(null);

  const [makingPreviewsPostId, setMakingPreviewsPostId] = useState<string | null>(null);

  /**
   * Comment sent: inserts into comments and notifies the post's author (not for one's own post).
   * contentId = the post.
   */
  const handleCreateComment = async (contentId: string) => {
    const commentText = commentDrafts[contentId]?.trim();

    if (!commentText) {
      notify("Write a comment first.", "info");
      return;
    }

    if (!userId) {
      notify("Log in to comment.", "error");
      return;
    }

    setCommentingPostId(contentId);

    const { error } = await supabase.from("comments").insert({
      content_id: contentId,
      user_id: userId,
      comment_text: commentText,
    });

    if (error) {
      logDev("COMMENT INSERT ERROR:", error);
      notify(friendlyError(error, "Could not post your comment."), "error");
      setCommentingPostId(null);
      return;
    }

    setCommentDrafts((prev) => ({ ...prev, [contentId]: "" }));

    await refresh();
    setCommentingPostId(null);

    const targetPost = posts.find((item) => item.id === contentId);

    if (targetPost?.user_id && targetPost.user_id !== userId) {
      await createNotification({
        recipientId: targetPost.user_id,
        actorId: userId,
        notificationType: "comment",
        title: "New comment on your post",
        body: `${fullName || "A researcher"} commented on your post: ${
          targetPost.title || "Untitled post"
        }`,
        linkUrl: `/feed?post=${targetPost.id}`,
        contentId: targetPost.id,
      });
    }
  };

  /** Save / Unsave: adds or removes a saved_posts row. */
  const handleToggleSave = async (post: Post) => {
    if (!userId) {
      notify("Log in to save posts.", "error");
      return;
    }

    setSavingPostId(post.id);

    if (post.is_saved) {
      const { error } = await supabase
        .from("saved_posts")
        .delete()
        .eq("user_id", userId)
        .eq("content_id", post.id);

      if (error) {
        logDev("UNSAVE POST ERROR:", error);
        notify(friendlyError(error, "Could not remove the post from your saved list."), "error");
        setSavingPostId(null);
        return;
      }
    } else {
      const { error } = await supabase.from("saved_posts").insert({
        user_id: userId,
        content_id: post.id,
      });

      if (error) {
        logDev("SAVE POST ERROR:", error);
        notify(friendlyError(error, "Could not save the post."), "error");
        setSavingPostId(null);
        return;
      }
    }

    await refresh();
    setSavingPostId(null);
  };

  /**
   * Collaboration form's "Send Request": inserts a research_requests row (collaboration, pending) to the
   * author and notifies them. One request per post.
   */
  const handleSendCollaborationRequest = async (post: Post) => {
    if (!userId) {
      notify("Log in to request collaboration.", "error");
      return;
    }

    if (!post.user_id) {
      notify("This post does not have a valid author.", "error");
      return;
    }

    if (post.user_id === userId) {
      notify("You cannot request collaboration on your own post.", "info");
      return;
    }

    const message =
      requestDrafts[post.id]?.trim() ||
      "I am interested in collaborating on this research work.";

    setRequestingPostId(post.id);

    const { data: insertedRequest, error } = await supabase
      .from("research_requests")
      .insert({
        content_id: post.id,
        requester_id: userId,
        receiver_id: post.user_id,
        request_type: "collaboration",
        message,
        status: "pending",
      })
      .select("id")
      .single();

    if (error) {
      logDev("COLLABORATION REQUEST ERROR:", error);
      notify(
        error.code === "23505"
          ? "You already sent a collaboration request for this post."
          : friendlyError(error, "Could not send the collaboration request."),
        "error",
      );
      setRequestingPostId(null);
      return;
    }

    setRequestDrafts((prev) => ({ ...prev, [post.id]: "" }));
    setOpenRequestPostId(null);

    await refresh();
    setRequestingPostId(null);
    notify("Collaboration request sent.", "success");

    await createNotification({
      recipientId: post.user_id,
      actorId: userId,
      notificationType: "collaboration_request",
      title: "New collaboration request",
      body: `${fullName || "A researcher"} requested to collaborate on: ${
        post.title || "Untitled post"
      }`,
      linkUrl: "/requests",
      contentId: post.id,
      requestId: insertedRequest?.id,
      requestKind: "research",
    });
  };

  /** Full paper form's "Request Access": inserts a paper_access_requests row (pending) and notifies the author. */
  const handleRequestFullPaperAccess = async (post: Post) => {
    if (!userId) {
      notify("Log in to request paper access.", "error");
      return;
    }

    if (!post.user_id) {
      notify("This paper does not have a valid owner.", "error");
      return;
    }

    if (post.user_id === userId) {
      notify("This is your own paper.", "info");
      return;
    }

    if (post.paper_access_request_status) {
      notify(`Access request already ${post.paper_access_request_status}.`, "info");
      return;
    }

    const reason =
      paperAccessRequestDrafts[post.id]?.trim() ||
      "I would like to read the full paper for academic/research purpose.";

    setPaperAccessRequestingPostId(post.id);

    const { data: insertedRequest, error } = await supabase
      .from("paper_access_requests")
      .insert({
        content_id: post.id,
        requester_id: userId,
        owner_id: post.user_id,
        reason,
        status: "pending",
      })
      .select("id")
      .single();

    if (error) {
      logDev("PAPER ACCESS REQUEST ERROR:", error);
      notify(
        error.code === "23505"
          ? "You already asked for access to this paper."
          : friendlyError(error, "Could not send the access request."),
        "error",
      );
      setPaperAccessRequestingPostId(null);
      return;
    }

    setPaperAccessRequestDrafts((prev) => ({ ...prev, [post.id]: "" }));
    setOpenPaperAccessPostId(null);

    await refresh();
    setPaperAccessRequestingPostId(null);
    notify("Full paper access request sent.", "success");

    await createNotification({
      recipientId: post.user_id,
      actorId: userId,
      notificationType: "paper_access_request",
      title: "New full paper access request",
      body: `${fullName || "A researcher"} requested access to your paper: ${
        post.title || "Untitled paper"
      }`,
      linkUrl: "/requests",
      contentId: post.id,
      requestId: insertedRequest?.id,
      requestKind: "paper_access",
    });
  };

  /** "Copy link to this post": copies <site>/feed?post=<id> (or shows it in a copy box). */
  const handleCopyPostLink = async (post: Post) => {
    const link = `${window.location.origin}/feed?post=${post.id}`;

    try {
      await navigator.clipboard.writeText(link);
      notify("Post link copied.", "success");
    } catch {
      await showCopyDialog("Copy this post link", link);
    }
  };

  /** "Hide" (after a confirm box): inserts a hidden_posts row; the post disappears for this reader only. */
  const handleHidePost = async (post: Post) => {
    if (!userId) {
      notify("Log in to hide posts.", "error");
      return;
    }

    const confirmed = await confirmAction({
      title: "Hide this post?",
      message:
        "It will no longer appear in your feed. You can still open it from a direct link.",
      confirmLabel: "Hide post",
    });

    if (!confirmed) return;

    const { error } = await supabase.from("hidden_posts").insert({
      content_id: post.id,
      user_id: userId,
    });

    if (error) {
      if (error.code === "23505") {
        await refresh();
        return;
      }

      logDev("HIDE POST ERROR:", error);
      notify(friendlyError(error, "Could not hide the post."), "error");
      return;
    }

    await refresh();
    notify("Post hidden from your feed.", "success");
  };

  /**
   * Author's "Make preview pictures" for a post that has none: reads its public files in the author's
   * browser and saves the pictures (makeAndSavePreviews).
   */
  const handleMakePreviews = async (post: Post) => {
    if (!userId || post.user_id !== userId || makingPreviewsPostId) return;

    const attachments = attachmentPreviewSources(post.attachments);
    if (attachments.length === 0) {
      notify("This post has no PDF, Word, PowerPoint, notebook or code file to make preview pictures from.", "info");
      return;
    }

    setMakingPreviewsPostId(post.id);
    try {
      const sources: PreviewSource[] = [];
      for (const att of attachments) {
        const response = await fetch(att.file_url);
        if (!response.ok) continue;
        sources.push({
          name: att.original_name || `file.${att.file_ext || ""}`,
          type: att.mime_type,
          blob: await response.blob(),
          attachmentId: att.id,
        });
      }

      const saved = await makeAndSavePreviews({ userId, contentId: post.id, sources });
      if (saved === 0) {
        notify("No preview pictures could be made from this post's files.", "info");
        return;
      }

      await refresh();
      notify(saved === 1 ? "A preview picture was added to your post." : `${saved} preview pictures were added to your post.`, "success");
    } catch (error) {
      logDev("MAKE PREVIEWS ERROR:", error);
      notify(friendlyError(error, "Could not make the preview pictures."), "error");
    } finally {
      setMakingPreviewsPostId(null);
    }
  };

  /**
   * Author's "Remove preview pictures" (after a confirm box): deletes the paper_extracted_images rows
   * and their pictures. The post and its files stay.
   */
  const handleRemovePreviews = async (post: Post) => {
    if (!userId || post.user_id !== userId || makingPreviewsPostId) return;

    const confirmed = await confirmAction({
      title: "Remove the preview pictures?",
      message: "The pictures made from your files are taken off this post. The post and its files stay as they are.",
      confirmLabel: "Remove pictures",
      tone: "danger",
    });
    if (!confirmed) return;

    setMakingPreviewsPostId(post.id);
    try {
      const { data, error } = await supabase
        .from("paper_extracted_images")
        .delete()
        .eq("content_id", post.id)
        .select("storage_path");
      if (error) throw error;

      const paths = (data || [])
        .map((row: { storage_path: string | null }) => row.storage_path)
        .filter((path): path is string => Boolean(path));
      if (paths.length > 0) {
        const { error: removeError } = await supabase.storage.from(PUBLIC_BUCKET_NAME).remove(paths);
        if (removeError) logDev("REMOVE PREVIEW FILES ERROR:", removeError);
      }

      await refresh();
      notify("The preview pictures were removed.", "success");
    } catch (error) {
      logDev("REMOVE PREVIEWS ERROR:", error);
      notify(friendlyError(error, "Could not remove the preview pictures."), "error");
    } finally {
      setMakingPreviewsPostId(null);
    }
  };

  /** Report form sent: inserts a post_reports row (reason, details) for the admins. */
  const handleReportPost = async (post: Post, reason: string, details: string) => {
    if (!userId) {
      notify("Log in to report posts.", "error");
      return;
    }

    if (post.user_id === userId) {
      notify("You cannot report your own post.", "info");
      return;
    }

    const { error } = await supabase.from("post_reports").insert({
      content_id: post.id,
      reporter_id: userId,
      reason,
      details: details.trim() || null,
      status: "pending",
    });

    if (error) {
      if (error.code === "23505") {
        notify("You have already reported this post.", "info");
        return;
      }

      logDev("REPORT POST ERROR:", error);
      notify(friendlyError(error, "Could not send the report."), "error");
      return;
    }

    notify("Report submitted. Thank you for helping keep AcademicOrbit safe.", "success");
  };

  return {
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
    makingPreviewsPostId,
    handleMakePreviews,
    handleRemovePreviews,
  };
}

/** Everything usePostActions returns (passed to PostList as actions). */
export type PostActions = ReturnType<typeof usePostActions>;

// Loads posts with everything a post card shows: author, files, comments, co-authors, save and request
// counts, preview pictures and the reader's own saves and requests. Shared by the Feed, Profile and
// Topic pages.

import { supabase } from "@/lib/supabase";
import { fetchPostCounts } from "@/lib/postCounts";
import { logDev } from "@/lib/log";
import type {
  Attachment,
  Comment,
  ContentAuthor,
  PaperAccessRequestStatus,
  PlatformAuthor,
  Post,
  PostPreview,
  Profile,
} from "./types";

/** Storage bucket of public post files and preview pictures. */
export const PUBLIC_BUCKET_NAME = "content-files";
/** Storage bucket of restricted full papers (opened only with a signed link). */
export const RESTRICTED_BUCKET_NAME = "restricted-papers";

/**
 * Post columns any signed-in reader may load. The full text is not one of them: it comes from
 * readable_post_texts(), which returns it only to readers allowed to see it.
 */
export const POST_COLUMNS =
  "id, title, abstract, content_category, visibility_mode, full_paper_access_mode, allow_full_paper_request, doi, keywords, publication_status, publisher_name, publication_date, post_type, created_at, user_id, profiles:profiles(full_name, email, department, profile_pic_url)";

/** A row selected with POST_COLUMNS. */
export type PostRow = {
  id: string;
  user_id: string | null;
  title: string | null;
  abstract: string | null;
  content_category: string | null;
  visibility_mode: string | null;
  full_paper_access_mode: string | null;
  allow_full_paper_request: boolean | null;
  doi: string | null;
  keywords: string | null;
  publication_status: string | null;
  publisher_name: string | null;
  publication_date: string | null;
  post_type: string | null;
  created_at: string | null;
  profiles: Profile | Profile[] | null;
};

/** A profile joined into a row (one object or a list of one). */
type EmbeddedProfile<T> = T | T[] | null | undefined;

/** The joined profile (or null). */
function firstOf<T>(value: EmbeddedProfile<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** A comments row with its author's profile. */
type CommentRow = Omit<Comment, "profiles"> & { profiles?: EmbeddedProfile<Profile> };
/** A content_authors row (co-author) with the profile. */
type AuthorRow = Omit<ContentAuthor, "profile"> & { profiles?: EmbeddedProfile<PlatformAuthor> };
/** A paper_access_requests row. */
type PaperAccessRow = {
  id: string;
  content_id: string;
  requester_id: string;
  owner_id: string;
  status: PaperAccessRequestStatus;
};

/**
 * Full texts the signed-in reader may read, by post id (database function readable_post_texts).
 * null when they could not be loaded, so the page keeps what it shows.
 */
export async function fetchReadableTexts(
  contentIds: string[],
): Promise<Record<string, string | null> | null> {
  const texts: Record<string, string | null> = {};

  if (contentIds.length === 0) return texts;

  const { data, error } = await supabase.rpc("readable_post_texts", {
    content_ids: contentIds,
  });

  if (error) {
    logDev("FETCH POST TEXTS ERROR:", error);
    return null;
  }

  for (const row of (data || []) as { content_id: string; content: string | null }[]) {
    texts[row.content_id] = row.content;
  }

  return texts;
}

/** Drops the posts this reader chose to hide (hidden_posts). */
export async function withoutHiddenPosts(rows: PostRow[], activeUserId?: string) {
  if (!activeUserId || rows.length === 0) return rows;

  const { data: hiddenRows, error: hiddenError } = await supabase
    .from("hidden_posts")
    .select("content_id")
    .eq("user_id", activeUserId)
    .in(
      "content_id",
      rows.map((item) => item.id),
    );

  if (hiddenError) {
    logDev("FETCH HIDDEN POSTS ERROR:", hiddenError);
  }

  const hiddenSet = new Set(
    ((hiddenRows || []) as { content_id: string }[]).map((row) => row.content_id),
  );

  return rows.filter((item) => !hiddenSet.has(item.id));
}

/**
 * Builds post cards for the rows (rows come from the page's posts query; activeUserId = the reader).
 * Returns null when the files could not be loaded, so the page keeps what it is showing.
 */
export async function hydratePosts(
  rows: PostRow[],
  activeUserId?: string,
): Promise<Post[] | null> {
  if (rows.length === 0) return [];

  const contentIds = rows.map((item) => item.id);

  const contentOwnerMap: Record<string, string | null> = {};
  rows.forEach((item) => {
    contentOwnerMap[item.id] = item.user_id;
  });

  // 1. The posts' files (content_attachments).
  const { data: attachments, error: attachmentError } = await supabase
    .from("content_attachments")
    .select("*")
    .in("content_id", contentIds)
    .order("created_at", { ascending: true });

  if (attachmentError) {
    logDev("FETCH ATTACHMENTS ERROR:", attachmentError);
    return null;
  }

  // 2. At once: comments, saves, collaboration requests, totals, full paper requests, co-authors, texts, previews.
  const [
    commentResult,
    savedResult,
    requestResult,
    counts,
    paperAccessResult,
    authorResult,
    texts,
    previewResult,
  ] = await Promise.all([
    supabase
      .from("comments")
      .select(
        "id, content_id, user_id, comment_text, created_at, profiles:profiles(full_name, email, department, profile_pic_url)",
      )
      .in("content_id", contentIds)
      .order("created_at", { ascending: true }),
    supabase
      .from("saved_posts")
      .select("content_id, user_id")
      .in("content_id", contentIds),
    supabase
      .from("research_requests")
      .select("content_id, requester_id, request_type")
      .in("content_id", contentIds)
      .eq("request_type", "collaboration"),
    fetchPostCounts(contentIds),
    supabase
      .from("paper_access_requests")
      .select("id, content_id, requester_id, owner_id, status")
      .in("content_id", contentIds),
    supabase
      .from("content_authors")
      .select(
        "id, content_id, profile_id, manual_name, author_order, author_role, profiles:profiles(id, full_name, email, department, profile_pic_url)",
      )
      .in("content_id", contentIds)
      .order("author_order", { ascending: true }),
    fetchReadableTexts(contentIds),
    supabase
      .from("paper_extracted_images")
      .select("id, content_id, attachment_id, image_url, page_number, image_order")
      .in("content_id", contentIds)
      .order("image_order", { ascending: true }),
  ]);

  if (previewResult.error) logDev("FETCH PREVIEWS ERROR:", previewResult.error);
  const previewMap: Record<string, PostPreview[]> = {};
  // Only preview pictures stored in our own content-files bucket are shown.
  ((previewResult.data || []) as (PostPreview & { content_id: string })[]).forEach((preview) => {
    if (!/^https?:\/\/[^\s"']+\/storage\/v1\/object\/public\/content-files\/uploads\//.test(preview.image_url)) return;
    (previewMap[preview.content_id] ||= []).push({
      id: preview.id,
      attachment_id: preview.attachment_id,
      image_url: preview.image_url,
      page_number: preview.page_number,
      image_order: preview.image_order,
    });
  });

  if (!texts) return null;

  if (commentResult.error) logDev("FETCH COMMENTS ERROR:", commentResult.error);
  if (savedResult.error) logDev("FETCH SAVED POSTS ERROR:", savedResult.error);
  if (requestResult.error) logDev("FETCH REQUESTS ERROR:", requestResult.error);
  if (paperAccessResult.error) logDev("FETCH PAPER ACCESS REQUESTS ERROR:", paperAccessResult.error);
  if (authorResult.error) logDev("FETCH CONTENT AUTHORS ERROR:", authorResult.error);

  const paperAccessStatusMap: Record<string, PaperAccessRequestStatus> = {};
  // 3. Posts whose full paper I may open (my approved paper_access_requests).
  const approvedAccessSet = new Set<string>();

  ((paperAccessResult.data || []) as PaperAccessRow[]).forEach((request) => {
    if (activeUserId && request.requester_id === activeUserId) {
      paperAccessStatusMap[request.content_id] = request.status;

      if (request.status === "approved") {
        approvedAccessSet.add(request.content_id);
      }
    }
  });

  const safeAttachments = (attachments || []) as Attachment[];
  // 4. Restricted full papers I may open (my own, or approved) get signed links for 1 hour; public files their public link.
  const signedPathsByBucket: Record<string, string[]> = {};

  for (const attachment of safeAttachments) {
    const accessLevel = attachment.access_level || "public";
    if (accessLevel !== "restricted") continue;

    const ownerId = contentOwnerMap[attachment.content_id];
    const isOwner = Boolean(activeUserId && ownerId === activeUserId);
    if (!isOwner && !approvedAccessSet.has(attachment.content_id)) continue;

    const bucketName = attachment.bucket_name || PUBLIC_BUCKET_NAME;
    (signedPathsByBucket[bucketName] ||= []).push(attachment.storage_path);
  }

  const signedUrlMap: Record<string, string> = {};

  await Promise.all(
    Object.entries(signedPathsByBucket).map(async ([bucketName, paths]) => {
      const { data: signedData, error: signedError } = await supabase.storage
        .from(bucketName)
        .createSignedUrls(paths, 60 * 60);

      if (signedError) {
        logDev("SIGNED URL ERROR:", signedError);
        return;
      }

      (signedData || []).forEach((item) => {
        if (item.path && item.signedUrl) {
          signedUrlMap[`${bucketName}/${item.path}`] = item.signedUrl;
        }
      });
    }),
  );

  const attachmentMap: Record<string, Attachment[]> = {};

  for (const attachment of safeAttachments) {
    const bucketName = attachment.bucket_name || PUBLIC_BUCKET_NAME;
    const accessLevel = attachment.access_level || "public";

    let fileUrl = attachment.file_url || "";

    if (accessLevel === "public") {
      fileUrl =
        supabase.storage.from(bucketName).getPublicUrl(attachment.storage_path).data
          ?.publicUrl || attachment.file_url;
    }

    if (accessLevel === "restricted") {
      fileUrl = signedUrlMap[`${bucketName}/${attachment.storage_path}`] || "";
    }

    (attachmentMap[attachment.content_id] ||= []).push({
      ...attachment,
      bucket_name: bucketName,
      access_level: accessLevel,
      file_url: fileUrl,
    });
  }

  const commentMap: Record<string, Comment[]> = {};

  ((commentResult.data || []) as CommentRow[]).forEach((comment) => {
    (commentMap[comment.content_id] ||= []).push({
      id: comment.id,
      content_id: comment.content_id,
      user_id: comment.user_id,
      comment_text: comment.comment_text,
      created_at: comment.created_at,
      profiles: firstOf(comment.profiles),
    });
  });

  const authorMap: Record<string, ContentAuthor[]> = {};

  ((authorResult.data || []) as AuthorRow[]).forEach((author) => {
    (authorMap[author.content_id] ||= []).push({
      id: author.id,
      content_id: author.content_id,
      profile_id: author.profile_id,
      manual_name: author.manual_name,
      author_order: author.author_order,
      author_role: author.author_role,
      profile: firstOf(author.profiles),
    });
  });

  const userSavedSet = new Set<string>();

  ((savedResult.data || []) as { content_id: string; user_id: string }[]).forEach((save) => {
    if (activeUserId && save.user_id === activeUserId) {
      userSavedSet.add(save.content_id);
    }
  });

  const userRequestedSet = new Set<string>();

  ((requestResult.data || []) as { content_id: string; requester_id: string }[]).forEach(
    (request) => {
      if (activeUserId && request.requester_id === activeUserId) {
        userRequestedSet.add(request.content_id);
      }
    },
  );

  // 5. One post card object per row.
  return rows.map((item) => ({
    id: item.id,
    user_id: item.user_id,
    title: item.title,
    content: texts[item.id] ?? null,
    abstract: item.abstract,
    content_category: item.content_category || "general_post",
    visibility_mode: item.visibility_mode || "public",
    full_paper_access_mode: item.full_paper_access_mode || "public",
    allow_full_paper_request: Boolean(item.allow_full_paper_request),
    doi: item.doi,
    keywords: item.keywords,
    publication_status: item.publication_status,
    publisher_name: item.publisher_name,
    publication_date: item.publication_date,
    post_type: item.post_type,
    created_at: item.created_at,
    profiles: firstOf(item.profiles),
    attachments: attachmentMap[item.id] || [],
    previews: previewMap[item.id] || [],
    authors: authorMap[item.id] || [],
    comments: commentMap[item.id] || [],
    save_count: counts.saves[item.id] || 0,
    is_saved: userSavedSet.has(item.id),
    request_count: counts.requests[item.id] || 0,
    has_requested: userRequestedSet.has(item.id),
    paper_access_request_status: paperAccessStatusMap[item.id] || null,
    has_full_paper_access: item.user_id === activeUserId || approvedAccessSet.has(item.id),
  }));
}

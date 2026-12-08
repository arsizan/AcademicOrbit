"use client";

// Feed page (/feed): data and actions. Loads the posts (50 at a time), keeps them live, and holds the
// pop-up post editor's state: publishing a post (files + create_post), co-authors, preview pictures and
// the Research Runbook's "Share as post" draft. Drawn by ./UI.tsx (FeedUI).
// Comment / save / request / hide / report on each post: lib/posts/usePostActions.ts.

import { useEffect, useMemo, useRef, useState } from "react";
import { getCurrentUserSafe, isAuthLockError } from "@/lib/authSafe";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/log";
import { asUploadBody, uploadProblem } from "@/lib/uploadRules";
import { safeFilterTerm } from "@/lib/searchTerm";
import {
  POST_COLUMNS,
  PUBLIC_BUCKET_NAME,
  RESTRICTED_BUCKET_NAME,
  hydratePosts,
  withoutHiddenPosts,
  type PostRow,
} from "@/lib/posts/loadPosts";
import { usePostActions } from "@/lib/posts/usePostActions";
import FeedUI, { type PlatformAuthor, type Post } from "./UI";
import LoadError from "@/components/LoadError";
import { friendlyError, isUnclearFailure, notify } from "@/lib/feedback";
import { newId } from "@/lib/ids";
import { COMPLETION_COLUMNS, profileCompletion } from "@/lib/profileCompletion";
import { makeAndSavePreviews, newPostPreviewSources } from "@/lib/posts/savePreviews";
import { postTypeInfo } from "@/lib/posts/postTypes";
import { clearExperimentPostDraft, readExperimentPostDraft } from "@/lib/runbook";

/** Posts loaded at first and added by each "Load more posts". */
const FEED_PAGE_SIZE = 50;
/** The feed stops growing at this many posts. */
const FEED_MAX_POSTS = 150;

/** A file uploaded for the new post, described for create_post(). */
type PendingAttachment = {
  storage_path: string;
  bucket_name: string;
  file_url: string;
  original_name: string;
  mime_type: string | null;
  file_ext: string;
  file_size: number;
  attachment_type: string;
  file_role: "full_paper" | "attachment";
};

/**
 * Kind of a file from its name and type: pdf, image, document, presentation, spreadsheet, code, text,
 * archive or other. Called by uploadAttachment.
 */
function detectAttachmentType(file: File) {
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  if (mime.includes("pdf") || name.endsWith(".pdf")) return "pdf";
  if (
    name.endsWith(".doc") ||
    name.endsWith(".docx") ||
    mime.includes("word")
  ) {
    return "document";
  }
  if (
    name.endsWith(".txt") ||
    name.endsWith(".md") ||
    mime.startsWith("text/")
  ) {
    return "text";
  }
  if (
    name.endsWith(".ppt") ||
    name.endsWith(".pptx") ||
    mime.includes("presentation")
  ) {
    return "presentation";
  }
  if (
    name.endsWith(".xls") ||
    name.endsWith(".xlsx") ||
    name.endsWith(".csv") ||
    mime.includes("spreadsheet")
  ) {
    return "spreadsheet";
  }
  if (mime.startsWith("image/")) return "image";
  if (
    name.endsWith(".py") ||
    name.endsWith(".js") ||
    name.endsWith(".ts") ||
    name.endsWith(".java") ||
    name.endsWith(".cpp") ||
    name.endsWith(".c") ||
    name.endsWith(".cs") ||
    name.endsWith(".php") ||
    name.endsWith(".rb") ||
    name.endsWith(".go") ||
    name.endsWith(".rs")
  ) {
    return "code";
  }
  if (name.endsWith(".zip") || name.endsWith(".rar") || name.endsWith(".7z")) {
    return "archive";
  }

  return "other";
}

/** Safe file extension (letters and digits only) for the storage path. */
function getFileExt(file: File) {
  const parts = file.name.split(".");
  const ext = parts.length > 1 ? (parts.pop() || "").toLowerCase() : "";
  return /^[a-z0-9]{1,10}$/.test(ext) ? ext : "bin";
}

/** A post can have at most 20 files (same limit as create_post in the database). */
const MAX_POST_FILES = 20;
/** A post can list at most 50 co-authors. */
const MAX_POST_AUTHORS = 50;

/** Holds the feed and the editor state and passes them to FeedUI. Rendered by app/feed/page.tsx. */
export default function FeedClient() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [userId, setUserId] = useState("");
const [fullName, setFullName] = useState("");
const [profilePicUrl, setProfilePicUrl] = useState("");
const [completion, setCompletion] = useState<{ score: number; missing: string[] } | null>(null);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [abstract, setAbstract] = useState("");
  const [postType, setPostType] = useState("research_note");
  const [contentCategory, setContentCategory] = useState("general_post");
  const [visibilityMode, setVisibilityMode] = useState("public");
  const [fullPaperAccessMode, setFullPaperAccessMode] = useState("public");
  const [doi, setDoi] = useState("");
  const [keywords, setKeywords] = useState("");

  const [files, setFiles] = useState<File[]>([]);
  const [fullPaperFile, setFullPaperFile] = useState<File | null>(null);

  const [coAuthorSearch, setCoAuthorSearch] = useState("");
  const [authorSuggestions, setAuthorSuggestions] = useState<PlatformAuthor[]>(
    [],
  );
  const [selectedPlatformAuthors, setSelectedPlatformAuthors] = useState<
    PlatformAuthor[]
  >([]);
  const [manualAuthorName, setManualAuthorName] = useState("");
  const [manualAuthors, setManualAuthors] = useState<string[]>([]);

  const [posts, setPosts] = useState<Post[]>([]);
  const [sharedExperiment, setSharedExperiment] = useState<{ id: string; title: string } | null>(null);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);
  const feedLimitRef = useRef(FEED_PAGE_SIZE);
  const loadingMorePostsRef = useRef(false);
  const feedRequestCounterRef = useRef(0);
  const shownFeedRequestRef = useRef(0);

  /** Names of the files chosen in the editor (shown under the file button). */
  const selectedFileNames = useMemo(
    () => files.map((file) => file.name),
    [files],
  );

  // Co-author search in the editor: when coAuthorSearch changes (typed in FeedUI), finds members by
  // name, email or department (profiles) and shows them as choices.
  useEffect(() => {
    const searchAuthors = async () => {
      const query = safeFilterTerm(coAuthorSearch);

      if (query.length < 2) {
        setAuthorSuggestions([]);
        return;
      }

      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, department, profile_pic_url")
        .or(
          `full_name.ilike.%${query}%,email.ilike.%${query}%,department.ilike.%${query}%`,
        )
        .limit(8);

      if (error) {
        logDev("AUTHOR SEARCH ERROR:", error);
        setAuthorSuggestions([]);
        return;
      }

      const safeData = ((data || []) as PlatformAuthor[]).filter(
        (profile) =>
          profile.id !== userId &&
          !selectedPlatformAuthors.some((author) => author.id === profile.id),
      );

      setAuthorSuggestions(safeData);
    };

    searchAuthors();
  }, [coAuthorSearch, selectedPlatformAuthors, userId]);

  /**
   * Loads the newest posts (lib/posts/loadPosts: posts, authors, files, comments, previews, saved and
   * hidden state). activeUserId = the signed-in member. Returns false if they could not be read.
   */
  const fetchPosts = async (activeUserId?: string): Promise<boolean> => {
    const requestId = ++feedRequestCounterRef.current;
    const isOutdated = () => requestId <= shownFeedRequestRef.current;
    const showPosts = (nextPosts: Post[], moreAvailable: boolean) => {
      if (isOutdated()) return;
      shownFeedRequestRef.current = requestId;
      setPosts(nextPosts);
      setHasMorePosts(moreAvailable);
    };

    const limit = feedLimitRef.current;

    const { data: contents, error: contentError } = await supabase
      .from("contents")
      .select(POST_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(limit + 1);

    if (contentError) {
      logDev("FETCH CONTENTS ERROR:", contentError);
      return false;
    }

    if (isOutdated()) return true;

    const rows = (contents || []) as PostRow[];
    const moreAvailable = rows.length > limit && limit < FEED_MAX_POSTS;

    const visibleRows = await withoutHiddenPosts(rows.slice(0, limit), activeUserId);

    if (visibleRows.length === 0) {
      showPosts([], moreAvailable);
      return true;
    }

    const hydrated = await hydratePosts(visibleRows, activeUserId);

    if (!hydrated) return false;

    showPosts(hydrated, moreAvailable);
    return true;
  };

  const postActions = usePostActions({
    userId,
    fullName,
    posts,
    refresh: async () => {
      await fetchPosts(userId);
    },
  });

  /** Runs on "Load more posts": asks for 50 more (up to 150). */
  const handleLoadMorePosts = async () => {
    if (!userId || loadingMorePostsRef.current) return;

    loadingMorePostsRef.current = true;
    setLoadingMorePosts(true);
    feedLimitRef.current = Math.min(
      FEED_MAX_POSTS,
      feedLimitRef.current + FEED_PAGE_SIZE,
    );

    try {
      await fetchPosts(userId);
    } finally {
      loadingMorePostsRef.current = false;
      setLoadingMorePosts(false);
    }
  };

  // On open: checks sign-in, loads the member's profile (an unfinished profile goes to /onboarding),
  // works out the completion reminder, fills the editor with a Runbook draft when the address has
  // ?compose=experiment, then loads the posts.
  useEffect(() => {
   const load = async () => {
  setLoading(true);

  try {
    const authUser = await getCurrentUserSafe();

    if (!authUser) {
      router.push("/auth/login");
      return;
    }

    const currentUserId = authUser.id;

    setUserId(currentUserId);

    const { data: profileData, error: profileError } = await supabase
      .from("profiles")
     .select(`onboarding_completed, ${COMPLETION_COLUMNS}`)
      .eq("id", currentUserId)
      .maybeSingle();

    if (profileError) {
      logDev("FEED PROFILE CHECK ERROR:", profileError);
      setLoadError(true);
      return;
    }

    const needsOnboarding =
      !profileData ||
      !profileData.onboarding_completed ||
      !profileData.full_name;

    if (needsOnboarding) {
      router.push("/onboarding?next=/feed");
      return;
    }

    setFullName(profileData.full_name || "");
    setProfilePicUrl(profileData.profile_pic_url || "");
    setCompletion(profileCompletion(profileData));

    if (new URLSearchParams(window.location.search).get("compose") === "experiment") {
      const draft = readExperimentPostDraft(currentUserId);
      if (draft) {
        const info = postTypeInfo(draft.postType);
        setPostType(info.value);
        setContentCategory(info.category);
        setTitle(draft.title);
        setContent(draft.content);
        setKeywords(draft.keywords);
        setSharedExperiment({ id: draft.experimentId, title: draft.experimentTitle });
      }
    }

    if (!(await fetchPosts(currentUserId))) setLoadError(true);
  } catch (error) {
    if (isAuthLockError(error)) {
      logDev("FEED AUTH LOCK ERROR:", error);
      return;
    }

    logDev("FEED LOAD ERROR:", error);
    setLoadError(true);
  } finally {
    setLoading(false);
  }
};

    load();
  }, [router]);
  // Live updates: listens (Supabase Realtime) to new or changed posts, comments, files and co-authors,
  // and reloads the feed shortly after.
  useEffect(() => {
  if (!userId) return;

  let refreshTimer: ReturnType<typeof setTimeout> | null = null;

  const scheduleFeedRefresh = () => {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
    }

    refreshTimer = setTimeout(() => {
      fetchPosts(userId);
    }, 800);
  };

  const channel = supabase
    .channel(`feed-realtime-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "contents",
      },
      scheduleFeedRefresh,
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "comments",
      },
      scheduleFeedRefresh,
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "content_attachments",
      },
      scheduleFeedRefresh,
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "content_authors",
      },
      scheduleFeedRefresh,
    )
    .subscribe();

  return () => {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
    }

    supabase.removeChannel(channel);
  };
}, [userId]);

  /** Empties the editor. Called after publishing and by "Close" on an unfinished post. */
  const resetPostForm = () => {
    setTitle("");
    setContent("");
    setAbstract("");
    setPostType("research_note");
    setContentCategory("general_post");
    setVisibilityMode("public");
    setFullPaperAccessMode("public");
    setDoi("");
    setKeywords("");
    setFiles([]);
    setFullPaperFile(null);
    setCoAuthorSearch("");
    setAuthorSuggestions([]);
    setSelectedPlatformAuthors([]);
    setManualAuthorName("");
    setManualAuthors([]);
  };

  /** Adds a member (profile picked from the co-author search) as co-author. */
  const handleAddPlatformAuthor = (profile: PlatformAuthor) => {
    if (selectedPlatformAuthors.some((author) => author.id === profile.id)) {
      return;
    }

    setSelectedPlatformAuthors((prev) => [...prev, profile]);
    setCoAuthorSearch("");
    setAuthorSuggestions([]);
  };

  /** Removes a member co-author. profileId comes from the chip's x button. */
  const handleRemovePlatformAuthor = (profileId: string) => {
    setSelectedPlatformAuthors((prev) =>
      prev.filter((author) => author.id !== profileId),
    );
  };

  /** Adds the typed name of a co-author who has no account. */
  const handleAddManualAuthor = () => {
    const cleanName = manualAuthorName.trim();

    if (!cleanName) return;

    if (manualAuthors.includes(cleanName)) {
      setManualAuthorName("");
      return;
    }

    setManualAuthors((prev) => [...prev, cleanName]);
    setManualAuthorName("");
  };

  /** Removes a typed co-author name. */
  const handleRemoveManualAuthor = (name: string) => {
    setManualAuthors((prev) =>
      prev.filter((authorName) => authorName !== name),
    );
  };

  /**
   * Uploads one file of the new post to storage: post files to content-files, a restricted full paper
   * to restricted-papers. Args come from handleCreatePost (file, the new post id, its position, bucket,
   * access level, role). The database row is written later by create_post.
   */
  const uploadAttachment = async ({
    file,
    contentId,
    index,
    bucketName,
    accessLevel,
    fileRole,
  }: {
    file: File;
    contentId: string;
    index: number;
    bucketName: string;
    accessLevel: "public" | "restricted";
    fileRole: "full_paper" | "attachment";
  }): Promise<PendingAttachment> => {
    const ext = getFileExt(file);
    const attachmentType = detectAttachmentType(file);
    const storagePath = `uploads/${userId}/${contentId}/${Date.now()}-${index}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(bucketName)
      .upload(storagePath, asUploadBody(file), {
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      throw uploadError;
    }

    let fileUrl = "";

    if (accessLevel === "public") {
      const { data: publicData } = supabase.storage
        .from(bucketName)
        .getPublicUrl(storagePath);

      fileUrl = publicData.publicUrl;
    }

    return {
      storage_path: storagePath,
      bucket_name: bucketName,
      file_url: fileUrl,
      original_name: file.name,
      mime_type: file.type || null,
      file_ext: ext,
      file_size: file.size,
      attachment_type: attachmentType,
      file_role: fileRole,
    };
  };

  /** Deletes the uploaded files again when the post could not be created. */
  const removeUploads = async (uploaded: PendingAttachment[]) => {
    const pathsByBucket = new Map<string, string[]>();
    uploaded.forEach((file) => {
      pathsByBucket.set(file.bucket_name, [
        ...(pathsByBucket.get(file.bucket_name) || []),
        file.storage_path,
      ]);
    });

    for (const [bucketName, paths] of pathsByBucket) {
      const { error } = await supabase.storage.from(bucketName).remove(paths);
      if (error) logDev("REMOVE UNUSED UPLOADS ERROR:", error);
    }
  };

  /**
   * Runs on "Post" in the pop-up editor (FeedUI.publishFromComposer). Uses the editor's state:
   * checks the form, uploads the files, creates the post with its files and co-authors in one database
   * call (create_post), makes preview pictures, links a Runbook experiment if the post came from one,
   * then empties the editor and reloads. Returns true when published (the pop-up then closes).
   */
  const handleCreatePost = async (): Promise<boolean> => {
    // 1. Check the form: title, text or abstract, paper rules, file and co-author limits.
    if (!title.trim()) {
      notify("Add a title first.", "info");
      return false;
    }

    if (!content.trim() && !abstract.trim()) {
      notify("Write the post text or an abstract first.", "info");
      return false;
    }

    const isPaper = contentCategory === "research_paper";

    if (isPaper && !abstract.trim()) {
      notify("For research paper posts, abstract is required.", "info");
      return false;
    }

    if (
      isPaper &&
      fullPaperAccessMode === "request_required" &&
      !fullPaperFile
    ) {
      notify("Upload the full paper file for request-based access.", "info");
      return false;
    }

    const fileProblem = [fullPaperFile, ...files]
      .filter((file): file is File => Boolean(file))
      .map((file) => uploadProblem(file))
      .find(Boolean);

    if (fileProblem) {
      notify(fileProblem, "error");
      return false;
    }

    if ((fullPaperFile ? 1 : 0) + files.length > MAX_POST_FILES) {
      notify(`A post can have up to ${MAX_POST_FILES} files.`, "info");
      return false;
    }

    if (selectedPlatformAuthors.length + manualAuthors.length > MAX_POST_AUTHORS) {
      notify(`A post can list up to ${MAX_POST_AUTHORS} co-authors.`, "info");
      return false;
    }

    setUploading(true);

    let contentId = "";
    const uploaded: PendingAttachment[] = [];
    let askedDatabase = false;

    // 2. Upload the full paper and the other files (a new post id is made first).
    try {
      contentId = newId();

      if (fullPaperFile) {
        const restricted =
          isPaper &&
          (fullPaperAccessMode === "request_required" ||
            fullPaperAccessMode === "private");

        uploaded.push(
          await uploadAttachment({
            file: fullPaperFile,
            contentId,
            index: 0,
            bucketName: restricted ? RESTRICTED_BUCKET_NAME : PUBLIC_BUCKET_NAME,
            accessLevel: restricted ? "restricted" : "public",
            fileRole: "full_paper",
          }),
        );
      }

      for (let i = 0; i < files.length; i++) {
        uploaded.push(
          await uploadAttachment({
            file: files[i],
            contentId,
            index: i + 1,
            bucketName: PUBLIC_BUCKET_NAME,
            accessLevel: "public",
            fileRole: "attachment",
          }),
        );
      }

      const authors = [
        ...selectedPlatformAuthors.map((author) => ({ profile_id: author.id })),
        ...manualAuthors.map((authorName) => ({ manual_name: authorName })),
      ];

      askedDatabase = true;
      // 3. Create the post, its files and co-authors in one step (database function create_post).
      const { error: createError } = await supabase.rpc("create_post", {
        p_id: contentId,
        p_title: title.trim(),
        p_content: content.trim(),
        p_abstract: abstract.trim() || null,
        p_post_type: postType,
        p_content_category: contentCategory,
        p_visibility_mode: visibilityMode,
        p_full_paper_access_mode: fullPaperAccessMode,
        p_doi: doi.trim() || null,
        p_keywords: keywords.trim() || null,
        p_authors: authors,
        p_attachments: uploaded,
      });

      if (createError) throw createError;
    } catch (error) {
      let saved = false;
      let keepUploads = false;
      if (askedDatabase && isUnclearFailure(error)) {
        const { data, error: checkError } = await supabase
          .from("contents")
          .select("id")
          .eq("id", contentId)
          .maybeSingle();
        if (data) saved = true;
        else if (checkError) keepUploads = true;
      }

      if (!saved) {
        logDev("CREATE POST ERROR:", error);
        if (!keepUploads) await removeUploads(uploaded);
        notify(friendlyError(error, "Could not create the post."), "error");
        setUploading(false);
        return false;
      }
    }

    // 4. Preview pictures from the post's PDF / Word / slides files (lib/posts/savePreviews).
    const paperRestricted =
      isPaper && (fullPaperAccessMode === "request_required" || fullPaperAccessMode === "private");
    const firstFile = fullPaperFile ? 1 : 0;
    const publicFiles: [File, number][] = [
      ...(fullPaperFile && !paperRestricted ? [[fullPaperFile, 0] as [File, number]] : []),
      ...files.map((file, i) => [file, firstFile + i] as [File, number]),
    ];
    const uploadIndex = new Map(publicFiles);
    const previewFiles = newPostPreviewSources(publicFiles.map(([file]) => file));
    if (previewFiles.length > 0) {
      try {
        const { data: attachmentRows } = await supabase
          .from("content_attachments")
          .select("id, storage_path")
          .eq("content_id", contentId);
        const idForPath = new Map(
          ((attachmentRows || []) as { id: string; storage_path: string }[]).map((row) => [row.storage_path, row.id]),
        );
        await makeAndSavePreviews({
          userId,
          contentId,
          sources: previewFiles.map((file) => ({
            name: file.name,
            type: file.type || null,
            blob: file,
            attachmentId: idForPath.get(uploaded[uploadIndex.get(file) ?? -1]?.storage_path ?? "") ?? null,
          })),
        });
      } catch (error) {
        logDev("POST PREVIEWS ERROR:", error);
        notify("Your post is published. Its preview pictures could not be saved.", "info");
      }
    }

    // 5. Runbook: the experiment this post was made from now links to the post.
    if (sharedExperiment) {
      const { data: linked, error: linkError } = await supabase
        .from("workspace_experiments")
        .update({ shared_post_id: contentId })
        .eq("id", sharedExperiment.id)
        .select("id");
      if (linkError || !linked || linked.length === 0) {
        logDev("LINK EXPERIMENT TO POST ERROR:", linkError);
        notify("Your post is published. It could not be linked to the experiment log.", "info");
      } else {
        notify("Your post is published, and the experiment log links to it.", "success");
      }
      clearExperimentPostDraft();
      setSharedExperiment(null);
    }

    // 6. Done: empty the editor and reload the feed.
    resetPostForm();
    await fetchPosts(userId);
    setUploading(false);
    return true;
  };

  /** Runs when the editor closes: ends a Runbook draft (clearExperimentPostDraft). */
  const handleComposerClosed = () => {
    if (!sharedExperiment) return;
    clearExperimentPostDraft();
    setSharedExperiment(null);
  };

  if (loadError) return <LoadError activePage="feed" />;

  return (
    <FeedUI
  loading={loading}
  uploading={uploading}
  userId={userId}
  fullName={fullName}
  profilePicUrl={profilePicUrl}
      title={title}
      content={content}
      abstract={abstract}
      postType={postType}
      contentCategory={contentCategory}
      visibilityMode={visibilityMode}
      fullPaperAccessMode={fullPaperAccessMode}
      doi={doi}
      keywords={keywords}
      fullPaperFile={fullPaperFile}
      posts={posts}
      selectedFileNames={selectedFileNames}
      coAuthorSearch={coAuthorSearch}
      authorSuggestions={authorSuggestions}
      selectedPlatformAuthors={selectedPlatformAuthors}
      manualAuthorName={manualAuthorName}
      manualAuthors={manualAuthors}
      setTitle={setTitle}
      setContent={setContent}
      setAbstract={setAbstract}
      setPostType={setPostType}
      setContentCategory={setContentCategory}
      setVisibilityMode={setVisibilityMode}
      setFullPaperAccessMode={setFullPaperAccessMode}
      setDoi={setDoi}
      setKeywords={setKeywords}
      setFiles={setFiles}
      setFullPaperFile={setFullPaperFile}
      setCoAuthorSearch={setCoAuthorSearch}
      setManualAuthorName={setManualAuthorName}
      handleAddPlatformAuthor={handleAddPlatformAuthor}
      handleRemovePlatformAuthor={handleRemovePlatformAuthor}
      handleAddManualAuthor={handleAddManualAuthor}
      handleRemoveManualAuthor={handleRemoveManualAuthor}
      handleCreatePost={handleCreatePost}
      handleDiscardPost={resetPostForm}
      postActions={postActions}
      handleGoToWorkspace={() => router.push("/workspace")}
      handleGoToMentorship={() => router.push("/mentorship")}
      handleGoToResearcher={(profileId) =>
        router.push(`/researchers/${profileId}`)
      }
      handleGoToRecommendations={(postId) =>
        router.push(`/recommendations?postId=${postId}`)
      }
      hasMorePosts={hasMorePosts}
      loadingMorePosts={loadingMorePosts}
      handleLoadMorePosts={handleLoadMorePosts}
      completion={completion}
      sharedExperimentTitle={sharedExperiment?.title ?? null}
      onComposerClosed={handleComposerClosed}
    />
  );
}

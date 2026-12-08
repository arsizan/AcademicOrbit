"use client";

// Profile > Posts tab: the member's own posts, newest first, as the same cards as the Feed.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PenSquare } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/log";
import { POST_COLUMNS, hydratePosts, type PostRow } from "@/lib/posts/loadPosts";
import { usePostActions } from "@/lib/posts/usePostActions";
import type { Post } from "@/lib/posts/types";
import PostList from "@/components/posts/PostList";
import { Avatar } from "@/components/posts/PostParts";

/** At most this many posts are shown. */
const PROFILE_POST_LIMIT = 50;

/** userId / fullName / profilePicUrl come from ProfileUI (the signed-in member). */
export default function ProfilePosts({
  userId,
  fullName,
  profilePicUrl,
}: {
  userId: string;
  fullName: string;
  profilePicUrl: string;
}) {
  const router = useRouter();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const requestRef = useRef(0);
  const shownRef = useRef(0);

  /**
   * Loads the member's posts (contents where user_id = userId), newest first.
   * Also used as refresh after a post action (usePostActions).
   */
  const fetchPosts = useCallback(async () => {
    if (!userId) return;
    const requestId = ++requestRef.current;

    const { data, error } = await supabase
      .from("contents")
      .select(POST_COLUMNS)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(PROFILE_POST_LIMIT);

    if (requestId !== requestRef.current) return;
    if (error) {
      logDev("PROFILE POSTS ERROR:", error);
      setFailed(true);
      return;
    }

    const rows = (data || []) as PostRow[];
    const hydrated = rows.length > 0 ? await hydratePosts(rows, userId) : [];
    if (requestId !== requestRef.current) return;
    if (!hydrated) {
      if (shownRef.current === 0) setFailed(true);
      return;
    }
    shownRef.current = hydrated.length;
    setFailed(false);
    setPosts(hydrated);
  }, [userId]);

  const postActions = usePostActions({ userId, fullName, posts, refresh: fetchPosts });

  // On open: load the posts.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      await fetchPosts();
      if (!cancelled) setLoading(false);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [fetchPosts]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <Avatar name={fullName || "You"} picUrl={profilePicUrl} size="card" />
        <Link
          href="/feed?compose=1"
          className="flex-1 rounded-full border border-border bg-background px-4 py-2.5 text-[15px] text-muted-foreground transition-colors hover:bg-muted"
        >
          Share your research, a question or an update…
        </Link>
      </div>

      {loading ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading your posts">
          {[0, 1].map((index) => (
            <div key={index} className="h-48 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      ) : failed ? (
        <div role="alert" className="rounded-2xl border border-border bg-card p-6 text-center">
          <p className="text-sm text-foreground">Your posts could not be loaded.</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchPosts().finally(() => setLoading(false));
            }}
            className="mt-3 rounded-full border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted"
          >
            Try again
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-orbit-soft text-orbit-ink">
            <PenSquare className="h-5 w-5" aria-hidden="true" />
          </span>
          {/* Empty state: no posts yet */}
          <h2 className="mt-4 font-serif text-xl font-semibold text-foreground">No posts yet</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
            Share a paper, a dataset, slides or a question. Everything you post shows here, newest first.
          </p>
          <Link
            href="/feed?compose=1"
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary/90"
          >
            <PenSquare className="h-4 w-4" aria-hidden="true" /> Write your first post
          </Link>
        </div>
      ) : (
        <PostList
          posts={posts}
          userId={userId}
          fullName={fullName}
          profilePicUrl={profilePicUrl}
          actions={postActions}
          onGoToResearcher={(profileId) => router.push(`/researchers/${profileId}`)}
          onGoToRecommendations={(postId) => router.push(`/recommendations?postId=${postId}`)}
        />
      )}
    </div>
  );
}

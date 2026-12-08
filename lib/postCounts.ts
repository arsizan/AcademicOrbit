// Save and collaboration-request totals of posts. The database function post_engagement_counts counts
// them (a member can only read their own saved_posts and research_requests rows).

import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/log";

/** One row of post_engagement_counts. */
type PostCountRow = {
  content_id: string;
  save_count: number | string;
  request_count: number | string;
};

/** Totals for the given posts: { saves, requests } by post id. Called by lib/posts/loadPosts.ts. */
export async function fetchPostCounts(contentIds: string[]) {
  const saves: Record<string, number> = {};
  const requests: Record<string, number> = {};

  if (contentIds.length === 0) return { saves, requests };

  const { data, error } = await supabase.rpc("post_engagement_counts", {
    content_ids: contentIds,
  });

  if (error) {
    logDev("FETCH POST COUNTS ERROR:", error);
    return { saves, requests };
  }

  for (const row of (data || []) as PostCountRow[]) {
    saves[row.content_id] = Number(row.save_count) || 0;
    requests[row.content_id] = Number(row.request_count) || 0;
  }

  return { saves, requests };
}

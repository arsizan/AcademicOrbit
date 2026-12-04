/*
 * 3 Dec 2026: saves a post's preview pictures (lib/posts/filePreviews.ts).
 *
 * The pictures go to the post's public folder in "content-files", next to its
 * files (uploads/<author>/<post>/preview-...), and one row per picture into
 * paper_extracted_images. That table and its rules are already in the
 * database: only the post's author can add rows, readers see them as they see
 * the post, and deleting the post deletes the pictures too. No SQL is needed.
 */

import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/log";
import type { Attachment } from "@/lib/posts/types";
import { isPictureFile, makePreviews, previewKind } from "./filePreviews";
import { PUBLIC_BUCKET_NAME } from "./loadPosts";

/** A file the previews may be made from, and the attachment row it became. */
export type PreviewSource = { name: string; type: string | null; blob: Blob; attachmentId: string | null };

/**
 * Makes and saves the previews. Returns how many were saved (0 when none
 * could be made). Throws only when saving failed; what was uploaded by then
 * is removed again.
 */
export async function makeAndSavePreviews({
  userId,
  contentId,
  sources,
}: {
  userId: string;
  contentId: string;
  sources: PreviewSource[];
}): Promise<number> {
  if (sources.length === 0) return 0;

  const pictures = await makePreviews(sources.map(({ name, type, blob }) => ({ name, type, blob })));
  if (pictures.length === 0) return 0;

  const stamp = Date.now();
  const uploadedPaths: string[] = [];

  try {
    const rows = [];
    for (let index = 0; index < pictures.length; index++) {
      const picture = pictures[index];
      const ext = picture.blob.type === "image/webp" ? "webp" : "jpg";
      const path = `uploads/${userId}/${contentId}/preview-${stamp}-${index + 1}.${ext}`;

      const { error } = await supabase.storage.from(PUBLIC_BUCKET_NAME).upload(path, picture.blob, {
        contentType: picture.blob.type || "image/jpeg",
        cacheControl: "31536000",
        upsert: false,
      });
      if (error) throw error;
      uploadedPaths.push(path);

      const { data } = supabase.storage.from(PUBLIC_BUCKET_NAME).getPublicUrl(path);
      rows.push({
        content_id: contentId,
        attachment_id: sources[picture.sourceIndex]?.attachmentId ?? null,
        image_url: data.publicUrl,
        storage_path: path,
        page_number: picture.pageNumber,
        image_order: index + 1,
      });
    }

    const { error } = await supabase.from("paper_extracted_images").insert(rows);
    if (error) throw error;
    return rows.length;
  } catch (error) {
    logDev("SAVE PREVIEWS ERROR:", error);
    if (uploadedPaths.length > 0) {
      await supabase.storage.from(PUBLIC_BUCKET_NAME).remove(uploadedPaths);
    }
    throw error;
  }
}

/** Files of a new post that previews can be made from (public files only). */
export function newPostPreviewSources(files: File[]): File[] {
  // A post with a picture of its own shows that picture instead.
  if (files.some((file) => isPictureFile(file.name, file.type))) return [];
  return files.filter((file) => previewKind(file.name, file.type));
}

/**
 * The attachments of an existing post that previews can be made from: public
 * files only (never a restricted full paper), and none when the post already
 * has a picture of its own.
 */
export function attachmentPreviewSources(attachments: Attachment[]): Attachment[] {
  if (attachments.some((att) => att.access_level !== "restricted" && isPictureFile(att.original_name || "", att.mime_type))) {
    return [];
  }
  return attachments.filter(
    (att) =>
      att.access_level !== "restricted" &&
      att.bucket_name !== "restricted-papers" &&
      Boolean(att.file_url) &&
      previewKind(att.original_name || `file.${att.file_ext || ""}`, att.mime_type),
  );
}

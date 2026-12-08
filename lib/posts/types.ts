// Shapes of a post as the post cards show it (Feed, Profile, Topic).

/** The author's profile fields. */
export type Profile = {
  full_name: string | null;
  email: string | null;
  department?: string | null;
  profile_pic_url?: string | null;
};

/** A co-author with an account. */
export type PlatformAuthor = {
  id: string;
  full_name: string | null;
  email: string | null;
  department: string | null;
  profile_pic_url: string | null;
};

/** A co-author row (member or a typed name). */
export type ContentAuthor = {
  id: string;
  content_id: string;
  profile_id: string | null;
  manual_name: string | null;
  author_order: number;
  author_role: string;
  profile: PlatformAuthor | null;
};

/** pending, approved or rejected. */
export type PaperAccessRequestStatus = "pending" | "approved" | "rejected" | null;

/** A file of a post (public, or a restricted full paper). */
export type Attachment = {
  id: string;
  content_id: string;
  file_url: string;
  storage_path: string;
  original_name: string;
  mime_type: string | null;
  file_ext: string | null;
  file_size: number | null;
  attachment_type: string;
  created_at: string;
  bucket_name?: string | null;
  access_level?: string | null;
  file_role?: string | null;
  is_full_paper?: boolean | null;
  is_preview_file?: boolean | null;
};

/** A preview picture made from one of the post's files. */
export type PostPreview = {
  id: string;
  attachment_id: string | null;
  image_url: string;
  page_number: number | null;
  image_order: number;
};

/** A comment with its author. */
export type Comment = {
  id: string;
  content_id: string;
  user_id: string;
  comment_text: string;
  created_at: string | null;
  profiles?: Profile | null;
};

/** A full post card: the post, author, files, previews, comments, co-authors, counts and my state. */
export type Post = {
  id: string;
  user_id: string | null;
  title: string | null;
  content: string | null;
  abstract: string | null;
  content_category: string | null;
  visibility_mode: string | null;
  full_paper_access_mode: string | null;
  allow_full_paper_request: boolean;
  doi: string | null;
  keywords: string | null;
  publication_status: string | null;
  publisher_name: string | null;
  publication_date: string | null;
  post_type: string | null;
  created_at: string | null;
  profiles?: Profile | null;
  attachments: Attachment[];
  previews?: PostPreview[];
  authors: ContentAuthor[];
  comments: Comment[];
  save_count: number;
  is_saved: boolean;
  request_count: number;
  has_requested: boolean;
  paper_access_request_status: PaperAccessRequestStatus;
  has_full_paper_access: boolean;
};

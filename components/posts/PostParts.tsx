"use client";

// 3 Dec 2026: ClampedText and NoAccountName (below)
import { useEffect, useId, useRef, useState } from "react";
import {
  BarChart2,
  BookOpen,
  Code,
  Database,
  Download,
  FileText,
  Image as ImageIcon,
  Lock,
  Presentation,
  // 16 Nov 2026: new design (post type badge)
  MessageSquareText,
  ScrollText,
} from "lucide-react";
import type { ViewerFile } from "@/components/FileViewerModal";
// 3 Dec 2026: PostPreview (preview pictures, at the end)
import type { Attachment, ContentAuthor, PostPreview } from "@/lib/posts/types";
// 16 Nov 2026: the list of post types
import { postTypeInfo, postTypeLabel, type PostTypeTone } from "@/lib/posts/postTypes";

// Small pieces of a post card shared by the Feed and Topic pages (audit RG-24).

// 16 Nov 2026: new design. The badge on a post: a small coloured label with
// an icon, one colour per kind of post (lib/posts/postTypes.ts).
const TONE_STYLE: Record<PostTypeTone, string> = {
  paper: "text-brand-700",
  output: "text-emerald-700",
  talk: "text-orbit-ink",
  community: "text-slate-600",
};

function TypeIcon({ tone, className }: { tone: PostTypeTone; className: string }) {
  switch (tone) {
    case "paper":
      return <ScrollText className={className} aria-hidden="true" />;
    case "output":
      return <Database className={className} aria-hidden="true" />;
    case "talk":
      return <Presentation className={className} aria-hidden="true" />;
    default:
      return <MessageSquareText className={className} aria-hidden="true" />;
  }
}

export function formatPostTime(dateString: string | null) {
  if (!dateString) return "Unknown time";
  try {
    const date = new Date(dateString);
    const diffMs = Date.now() - date.getTime();
    const diffMinutes = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMinutes / 60);
    const diffDays = Math.floor(diffHours / 24);
    if (diffMinutes < 1) return "Just now";
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
  } catch {
    return "Unknown time";
  }
}

export function formatFileSize(bytes: number | null) {
  if (!bytes || bytes <= 0) return "Unknown size";
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatLabel(value: string | null | undefined) {
  return (value || "general_post").replaceAll("_", " ");
}

export function getAuthorName(author: ContentAuthor) {
  return (
    author.profile?.full_name ||
    author.profile?.email?.split("@")[0] ||
    author.manual_name ||
    "Unnamed author"
  );
}

export function attachmentToViewerFile(att: Attachment): ViewerFile {
  return {
    id: att.id,
    url: att.file_url,
    name: att.original_name || "Research file",
    mime_type: att.mime_type,
    file_ext: att.file_ext,
    attachment_type: att.attachment_type,
    file_size: att.file_size,
  };
}

function colorFromString(s: string) {
  // 16 Nov 2026: new design (navy, blue, teal, green, plum, amber-brown; white
  // initials read at 5:1 or more on each)
  const palette = ["#1d3fa8", "#16224a", "#0e7490", "#047857", "#8a3566", "#a64b08"];
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
  return palette[Math.abs(hash) % palette.length];
}

function getInitials(name: string | null | undefined) {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "U";
}

export function Avatar({
  name,
  picUrl,
  size = "md",
}: {
  name: string;
  picUrl?: string | null;
  // 3 Dec 2026: "card", the author's photo on a post
  size?: "xs" | "sm" | "md" | "card" | "lg";
}) {
  const s = {
    xs: "w-6 h-6 text-[10px]",
    sm: "w-8 h-8 text-xs",
    md: "w-10 h-10 text-sm",
    card: "w-12 h-12 text-[15px]",
    lg: "w-14 h-14 text-base",
  }[size];
  const color = colorFromString(name || "U");
  const initials = getInitials(name);
  return (
    <div
      className={`${s} rounded-full flex items-center justify-center font-semibold text-white flex-shrink-0 overflow-hidden`}
      style={{ backgroundColor: color }}
    >
      {picUrl ? (
        // User photos come from Supabase Storage at any size; next/image would
        // send every one through Vercel's optimiser, so a plain lazy img is used.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picUrl} alt={name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </div>
  );
}

export function TypeBadge({ postType }: { postType: string | null }) {
  const info = postTypeInfo(postType);
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${TONE_STYLE[info.tone]}`}
    >
      <TypeIcon tone={info.tone} className="h-3.5 w-3.5" />
      {postTypeLabel(postType)}
    </span>
  );
}

function AttachmentTypeIcon({ type, className }: { type: string; className: string }) {
  switch (type) {
    case "presentation":
      return <Presentation className={className} aria-hidden="true" />;
    case "spreadsheet":
      return <BarChart2 className={className} aria-hidden="true" />;
    case "image":
      return <ImageIcon className={className} aria-hidden="true" />;
    case "code":
      return <Code className={className} aria-hidden="true" />;
    case "archive":
      return <Database className={className} aria-hidden="true" />;
    default:
      return <FileText className={className} aria-hidden="true" />;
  }
}

export function AttachmentPreview({ att, onOpen }: { att: Attachment; onOpen: () => void }) {
  const publicUrl = att.file_url;
  const isRestricted = att.access_level === "restricted";
  const isFullPaper = Boolean(att.is_full_paper);
  const isImage = att.attachment_type === "image" || att.mime_type?.startsWith("image/");
  const isPdf =
    att.attachment_type === "pdf" || att.mime_type === "application/pdf" || att.file_ext === "pdf";

  if (isRestricted && !publicUrl) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center flex-shrink-0">
          <Lock className="w-5 h-5 text-amber-600" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-amber-900 truncate">
            {att.original_name || "Restricted full paper"}
          </p>
          <p className="text-xs text-amber-700 mt-0.5">
            Full paper restricted. Request access to view or download.
          </p>
        </div>
      </div>
    );
  }

  if (isImage && publicUrl) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="block w-full overflow-hidden rounded-xl border border-border bg-card text-left hover:shadow-md transition-shadow"
      >
        {/* Uploaded images come from Supabase Storage; see Avatar. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={publicUrl}
          alt={att.original_name || "Research attachment"}
          loading="lazy"
          decoding="async"
          className="w-full max-h-[420px] object-cover bg-slate-100"
        />
        <div className="px-3 py-2 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2 min-w-0">
            <ImageIcon className="w-4 h-4 text-blue-500 flex-shrink-0" aria-hidden="true" />
            <span className="text-xs text-foreground font-medium truncate">
              {att.original_name || "Image"}
            </span>
          </div>
          <span className="text-xs text-primary font-semibold whitespace-nowrap">Open</span>
        </div>
      </button>
    );
  }

  const tint = isFullPaper
    ? "bg-indigo-50/60 border-indigo-200 hover:bg-indigo-50"
    : isPdf
      ? "bg-red-50/50 border-border hover:bg-red-50"
      : "bg-slate-50 border-border hover:bg-slate-100";
  const iconBg = isFullPaper
    ? "bg-indigo-100 text-indigo-600"
    : isPdf
      ? "bg-red-100 text-red-600"
      : "bg-slate-200 text-slate-600";

  // 3 Dec 2026: a larger file card: a small drawing of a page with the file
  // type, the name on up to two lines, and an "Open" button.
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex items-center gap-4 p-3.5 rounded-xl border w-full text-left transition-colors group ${tint}`}
    >
      <div
        className="relative flex h-[68px] w-[54px] flex-shrink-0 flex-col justify-between overflow-hidden rounded-md border border-border bg-white p-1.5 shadow-sm"
        aria-hidden="true"
      >
        <span className="space-y-1">
          <span className="block h-[3px] w-full rounded bg-slate-200" />
          <span className="block h-[3px] w-4/5 rounded bg-slate-200" />
          <span className="block h-[3px] w-full rounded bg-slate-200" />
          <span className="block h-[3px] w-3/5 rounded bg-slate-200" />
        </span>
        <span className={`flex h-5 items-center justify-center rounded ${iconBg}`}>
          {isFullPaper ? (
            <BookOpen className="h-3 w-3" aria-hidden="true" />
          ) : isPdf ? (
            <span className="text-[9px] font-bold tracking-wide">PDF</span>
          ) : (
            <AttachmentTypeIcon type={att.attachment_type} className="h-3 w-3" />
          )}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-all text-[15px] font-semibold leading-snug text-foreground">
          {att.original_name || "Research attachment"}
        </p>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {isFullPaper ? "Full paper · " : ""}
          {formatLabel(att.attachment_type)} · {formatFileSize(att.file_size)}
        </p>
      </div>
      <span className="hidden flex-shrink-0 items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[13px] font-semibold text-primary ring-1 ring-border transition-colors group-hover:bg-primary group-hover:text-white group-hover:ring-primary sm:inline-flex">
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Open
      </span>
      <Download
        className="h-4 w-4 flex-shrink-0 text-muted-foreground transition-colors group-hover:text-primary sm:hidden"
        aria-hidden="true"
      />
    </button>
  );
}

/*
 * 3 Dec 2026: text cut to a few lines with "Show more" under it, like a
 * Facebook post (the abstract shows 2 lines, the post text 6). The button is
 * only there when the text really is longer, measured in the browser, so it
 * is right on a phone and on a wide screen alike.
 */
export function ClampedText({
  text,
  lines,
  className = "",
}: {
  text: string;
  lines: 2 | 6;
  className?: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || open || typeof ResizeObserver === "undefined") return;
    // Called once at the start and whenever the width changes.
    const observer = new ResizeObserver(() => setCut(node.scrollHeight > node.clientHeight + 1));
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, text]);

  const clamp = lines === 2 ? "line-clamp-2" : "line-clamp-6";

  return (
    <>
      <p ref={ref} className={`${className} ${open ? "" : clamp}`}>
        {text}
      </p>
      {(cut || open) && (
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          className="mt-1 text-sm font-semibold text-primary hover:underline"
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}

/*
 * 3 Dec 2026: a co-author who is not on AcademicOrbit (typed in by name).
 * Their name can be pressed like the others; it says so instead of opening
 * a profile.
 */
export function NoAccountName({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const noteId = useId();
  const wrapperRef = useRef<HTMLSpanElement>(null);

  // Closes with Escape and with a press anywhere else (phones do not always
  // move the focus away from a button, so blur alone is not enough).
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <span ref={wrapperRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        onBlur={() => setOpen(false)}
        aria-expanded={open}
        aria-controls={noteId}
        className="font-medium text-foreground underline decoration-muted-foreground/50 decoration-dotted underline-offset-4 transition-colors hover:text-primary"
      >
        {name}
      </button>
      <span
        id={noteId}
        role="status"
        className={`absolute left-0 top-full z-30 mt-1.5 w-max max-w-[260px] rounded-lg bg-ink px-3 py-2 text-xs font-medium leading-snug text-white shadow-lg ${
          open ? "" : "hidden"
        }`}
      >
        {open ? "This person has no account in AcademicOrbit" : ""}
      </span>
    </span>
  );
}

/*
 * 3 Dec 2026: the preview pictures of a post, made from its files (a PDF's
 * first pages, the pictures inside a Word or PowerPoint file, the first lines
 * of code), like the page previews on ResearchGate. One picture is shown wide;
 * two to four side by side. A click opens them large.
 */
export function previewName(preview: PostPreview, attachments: Attachment[], index: number) {
  const file = attachments.find((att) => att.id === preview.attachment_id)?.original_name;
  if (preview.page_number) return file ? `Page ${preview.page_number} of ${file}` : `Page ${preview.page_number}`;
  return file ? `Picture ${index + 1} from ${file}` : `Preview picture ${index + 1}`;
}

export function previewToViewerFile(preview: PostPreview, attachments: Attachment[], index: number): ViewerFile {
  const ext = /\.jpe?g$/i.test(preview.image_url) ? "jpg" : "webp";
  return {
    id: preview.id,
    url: preview.image_url,
    name: previewName(preview, attachments, index),
    mime_type: ext === "jpg" ? "image/jpeg" : "image/webp",
    file_ext: ext,
    attachment_type: "image",
    file_size: null,
  };
}

export function PostPreviews({
  previews,
  attachments,
  onOpen,
}: {
  previews: PostPreview[];
  attachments: Attachment[];
  onOpen: (index: number) => void;
}) {
  const shown = previews.slice(0, 4);
  if (shown.length === 0) return null;

  const count = shown.length;
  const grid =
    count === 1 ? "grid-cols-1" : count === 2 ? "grid-cols-2" : count === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4";

  const fileIds = Array.from(new Set(shown.map((preview) => preview.attachment_id)));
  const fileName =
    fileIds.length === 1 ? attachments.find((att) => att.id === fileIds[0])?.original_name : undefined;

  return (
    <figure className="mt-5">
      <ul className={`grid gap-2 ${grid}`}>
        {shown.map((preview, index) => {
          const isPage = Boolean(preview.page_number);
          const shape = count === 1 ? "aspect-[16/10]" : isPage ? "aspect-[3/4]" : "aspect-[4/3]";
          return (
            <li key={preview.id}>
              <button
                type="button"
                onClick={() => onOpen(index)}
                className="group relative block w-full overflow-hidden rounded-xl border border-border bg-white transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a picture in the site's storage, any size */}
                <img
                  src={preview.image_url}
                  alt={previewName(preview, attachments, index)}
                  loading="lazy"
                  decoding="async"
                  className={`w-full ${shape} ${
                    isPage ? "object-cover object-top" : "object-contain"
                  } transition-transform duration-300 group-hover:scale-[1.015] motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
                />
                {isPage && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 left-2 rounded-full bg-slate-900/75 px-2 py-0.5 text-[11px] font-medium text-white"
                  >
                    Page {preview.page_number}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <figcaption className="mt-2 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
        <ImageIcon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
        <span className="truncate">{fileName ? `Preview from ${fileName}` : "Previews from the attached files"}</span>
      </figcaption>
    </figure>
  );
}

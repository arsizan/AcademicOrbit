// What may be uploaded and how big. The storage buckets enforce the same on the server; these checks give a
// clear message before a long upload. A type not on the list is still accepted, but stored as a download.

/** Post and workspace files: 50 MB. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Profile photos and covers: 5 MB. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Pictures: PNG, JPEG, GIF, WebP. */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/** Types stored as they are: PDF, Word, PowerPoint, Excel, ZIP, JSON, CSV, text, Markdown, pictures. */
export const FILE_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
  "application/x-zip-compressed",
  "application/json",
  "text/csv",
  "text/plain",
  "text/markdown",
  ...IMAGE_TYPES,
  "application/octet-stream",
];

/** Voice messages, as browsers record them (chats only). */
export const AUDIO_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac"];

/** Chat files and voice messages: 25 MB. */
export const MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024;

/** FILE_TYPES as a set. */
const SAFE = new Set(FILE_TYPES);

/** Bytes as "25 MB". */
function megabytes(bytes: number) {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

/**
 * What is wrong with the file (empty, too big, not a picture when imagesOnly), or "" when it is fine.
 * Used by the Feed, Profile and Workspace uploads.
 */
export function uploadProblem(file: File, options: { imagesOnly?: boolean } = {}) {
  if (file.size === 0) return `"${file.name}" is empty.`;

  if (options.imagesOnly) {
    if (!IMAGE_TYPES.includes(file.type)) {
      return `"${file.name}" is not a PNG, JPG, GIF or WebP image.`;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return `"${file.name}" is larger than ${megabytes(MAX_IMAGE_BYTES)}.`;
    }
    return "";
  }

  if (file.size > MAX_FILE_BYTES) {
    return `"${file.name}" is larger than ${megabytes(MAX_FILE_BYTES)}.`;
  }
  return "";
}

/** The same for a chat file (not empty, max 25 MB). */
export function chatUploadProblem(file: File) {
  if (file.size === 0) return `"${file.name}" is empty.`;
  if (file.size > MAX_CHAT_FILE_BYTES) {
    return `"${file.name}" is larger than ${megabytes(MAX_CHAT_FILE_BYTES)}. Share bigger files in a workspace.`;
  }
  return "";
}

/** Other names browsers use for the same audio formats. */
const AUDIO_ALIASES: Record<string, string> = {
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/mp3": "audio/mpeg",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/x-aac": "audio/aac",
};

/**
 * The file as it should be stored: known types keep their type, others become downloads; in chats
 * (allowAudio) audio keeps its type so it plays in the browser.
 */
export function asUploadBody(file: File, options: { allowAudio?: boolean } = {}) {
  const type = (file.type || "").toLowerCase();
  if (SAFE.has(type)) return file;

  if (options.allowAudio) {
    const audio = AUDIO_ALIASES[type] || type;
    if (AUDIO_TYPES.includes(audio)) {
      return audio === type ? file : new File([file], file.name, { type: audio });
    }
  }

  return new File([file], file.name, { type: "application/octet-stream" });
}

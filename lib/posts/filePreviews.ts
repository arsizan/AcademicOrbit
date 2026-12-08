// Preview pictures made from a post's files in the author's browser (like ResearchGate's page previews):
// PDF = the first pages (PDF.js); Word / PowerPoint / Excel / OpenDocument = the pictures inside;
// Jupyter notebook = its plots (or its code); code and text = the first lines drawn like an editor;
// ZIP = pictures inside. Saved by lib/posts/savePreviews.ts.

/** At most 4 preview pictures per post. */
export const MAX_PREVIEWS = 4;

/** Width a PDF page is drawn at (px). */
const PAGE_WIDTH = 1100;
/** Longest side of a preview picture (px). */
const MAX_SIDE = 1200;
/** WebP / JPEG quality of the pictures. */
const QUALITY = 0.82;
/** Pictures narrower than this (icons, logos) are skipped. */
const MIN_WIDTH = 240;
/** Pictures lower than this are skipped. */
const MIN_HEIGHT = 160;
/** Only the start of a code / text file is read. */
const MAX_TEXT_BYTES = 400 * 1024;
/** Notebooks larger than this are skipped. */
const MAX_NOTEBOOK_BYTES = 25 * 1024 * 1024;

/** One preview picture, its PDF page (if any) and which file it came from. */
export type PreviewPicture = {
  blob: Blob;
  pageNumber: number | null;
  sourceIndex: number;
};

/** What kind of preview a file can give. */
type Kind = "pdf" | "office" | "notebook" | "code" | "archive";

/** Office / OpenDocument extensions (ZIP files with pictures inside). */
const OFFICE = new Set(["docx", "pptx", "xlsx", "odt", "odp", "ods"]);
/** Code and text extensions (drawn as code). */
const CODE = new Set([
  "py", "js", "mjs", "cjs", "ts", "tsx", "jsx", "java", "c", "h", "cpp", "hpp", "cc", "cs", "go",
  "rs", "rb", "php", "m", "r", "jl", "sql", "sh", "swift", "kt", "scala", "dart", "lua", "pl",
  "tex", "bib", "md", "txt", "csv", "tsv", "json", "yaml", "yml", "toml", "xml", "html", "css",
]);
/** Picture file names inside a ZIP. */
const PICTURE = /\.(png|jpe?g|gif|webp|bmp)$/i;

/** File extension in lower case ("pdf"). */
export function fileExt(name: string) {
  const match = /\.([A-Za-z0-9]+)$/.exec(name);
  return match ? match[1].toLowerCase() : "";
}

/** What kind of preview a file can give (pdf, office, archive, notebook, code), or null. */
export function previewKind(name: string, type?: string | null): Kind | null {
  const ext = fileExt(name);
  if (ext === "pdf" || type === "application/pdf") return "pdf";
  if (OFFICE.has(ext)) return "office";
  if (ext === "ipynb") return "notebook";
  if (ext === "zip") return "archive";
  if (CODE.has(ext)) return "code";
  return null;
}

/** True for a picture file (a post with a picture needs no previews). */
export function isPictureFile(name: string, type?: string | null) {
  return Boolean(type?.startsWith("image/")) || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
}

/** Bytes as a file. */
function bytesToBlob(bytes: Uint8Array, type = "") {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type });
}

/** Picture type from a file name. */
function pictureType(name: string) {
  const ext = fileExt(name);
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "bmp") return "image/bmp";
  return `image/${ext}`;
}

/** The canvas as WebP (JPEG where the browser cannot make WebP). */
async function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  const webp = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", QUALITY));
  if (webp && webp.type === "image/webp") return webp;
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
}

/** A new canvas of the given size. */
function newCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  return { canvas, context };
}

/** A picture shrunk to at most MAX_SIDE; null when it is too small to show. */
async function shrinkPicture(blob: Blob): Promise<Blob | null> {
  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width < MIN_WIDTH || bitmap.height < MIN_HEIGHT) return null;
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const { canvas, context } = newCanvas(bitmap.width * scale, bitmap.height * scale);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvasToBlob(canvas);
  } finally {
    bitmap.close();
  }
}

/** The first pages of a PDF as pictures (at most limit). */
async function pdfPages(file: Blob, limit: number): Promise<{ blob: Blob; pageNumber: number }[]> {
  const pdfjs = await import("pdfjs-dist");
  const port = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  const worker = pdfjs.PDFWorker.create({ port });
  const pictures: { blob: Blob; pageNumber: number }[] = [];

  try {
    const task = pdfjs.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      worker,
      useSystemFonts: true,
      enableXfa: false,
      stopAtErrors: false,
    });

    try {
      const pdf = await task.promise;
      for (let number = 1; number <= Math.min(pdf.numPages, limit); number++) {
        const page = await pdf.getPage(number);
        const scale = Math.min(2, PAGE_WIDTH / page.getViewport({ scale: 1 }).width);
        const viewport = page.getViewport({ scale });
        const { canvas, context } = newCanvas(viewport.width, viewport.height);
        await page.render({ canvas, canvasContext: context, viewport, background: "#ffffff" }).promise;
        page.cleanup();
        const blob = await canvasToBlob(canvas);
        if (blob) pictures.push({ blob, pageNumber: number });
      }
    } finally {
      await task.destroy();
    }
  } finally {
    worker.destroy();
    port.terminate();
  }

  return pictures;
}

/** Pictures inside a ZIP-based file (Office, OpenDocument, .zip) whose path matches inside. */
async function picturesInZip(file: Blob, inside: RegExp, limit: number): Promise<Blob[]> {
  const { unzipSync } = await import("fflate");
  const bytes = new Uint8Array(await file.arrayBuffer());
  /** A picture inside the ZIP that may be used (no Mac extras, not huge). */
  const usable = (name: string, originalSize: number) =>
    inside.test(name) && PICTURE.test(name) && !name.includes("__MACOSX") && originalSize < 25 * 1024 * 1024;

  const names: string[] = [];
  unzipSync(bytes, {
    filter: (entry) => {
      if (usable(entry.name, entry.originalSize)) names.push(entry.name);
      return false;
    },
  });
  names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const wanted = new Set(names.slice(0, limit * 4));
  if (wanted.size === 0) return [];
  const entries = unzipSync(bytes, { filter: (entry) => wanted.has(entry.name) });

  const pictures: Blob[] = [];
  for (const name of names) {
    if (pictures.length >= limit) break;
    if (!entries[name]) continue;
    try {
      const picture = await shrinkPicture(bytesToBlob(entries[name], pictureType(name)));
      if (picture) pictures.push(picture);
    } catch {
    }
  }
  return pictures;
}

/** The first lines of a code or text file, drawn like a code editor. */
async function codePicture(fileName: string, text: string): Promise<Blob | null> {
  const lines = text.replace(/\t/g, "    ").replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();
  if (lines.length === 0) return null;

  const width = 1200;
  const lineHeight = 31;
  const shown = lines.slice(0, 18);
  const height = 72 + shown.length * lineHeight + 34;
  const { canvas, context } = newCanvas(width, height);

  context.fillStyle = "#0c1530";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#16224a";
  context.fillRect(0, 0, width, 52);
  ["#f87171", "#fbbf24", "#34d399"].forEach((colour, index) => {
    context.fillStyle = colour;
    context.beginPath();
    context.arc(28 + index * 22, 26, 7, 0, Math.PI * 2);
    context.fill();
  });
  context.fillStyle = "#c7d2f5";
  context.font = "600 20px system-ui, -apple-system, 'Segoe UI', sans-serif";
  context.fillText(fileName.length > 70 ? `${fileName.slice(0, 67)}…` : fileName, 104, 33);

  const mono = "21px Menlo, Consolas, 'DejaVu Sans Mono', 'Courier New', monospace";
  context.font = mono;
  const maxText = width - 110;
  shown.forEach((line, index) => {
    const y = 72 + index * lineHeight + 20;
    context.fillStyle = "#5b6b9a";
    context.textAlign = "right";
    context.fillText(String(index + 1), 62, y);
    context.textAlign = "left";
    const trimmed = line.trimStart();
    context.fillStyle = /^(#|\/\/|%|--|\/\*|\*)/.test(trimmed) ? "#8fa3d9" : "#e6ebff";
    let visible = line;
    while (visible.length > 0 && context.measureText(visible).width > maxText) visible = visible.slice(0, -1);
    if (visible.length < line.length) visible = `${visible.slice(0, -1)}…`;
    context.fillText(visible, 84, y);
  });

  if (lines.length > shown.length) {
    const fade = context.createLinearGradient(0, height - 90, 0, height);
    fade.addColorStop(0, "rgba(12,21,48,0)");
    fade.addColorStop(1, "rgba(12,21,48,1)");
    context.fillStyle = fade;
    context.fillRect(0, height - 90, width, 90);
  }

  return canvasToBlob(canvas);
}

/** The start of a file as text. */
async function readText(file: Blob, limit: number) {
  return new TextDecoder("utf-8", { fatal: false }).decode(await file.slice(0, limit).arrayBuffer());
}

/** One cell of a Jupyter notebook. */
type NotebookCell = {
  cell_type?: string;
  source?: string | string[];
  outputs?: { data?: Record<string, string | string[]> }[];
};

/** Notebook text that may be split into lines. */
function joinText(value: string | string[] | undefined) {
  return Array.isArray(value) ? value.join("") : value || "";
}

/** A base64 picture in a notebook as bytes. */
function base64ToBytes(text: string) {
  const binary = atob(text.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** A notebook's plots; when it has none, a picture of its code. */
async function notebookPictures(fileName: string, file: Blob, limit: number): Promise<Blob[]> {
  if (file.size > MAX_NOTEBOOK_BYTES) return [];
  const notebook = JSON.parse(await file.text()) as { cells?: NotebookCell[] };
  const cells = Array.isArray(notebook.cells) ? notebook.cells : [];
  const pictures: Blob[] = [];

  for (const cell of cells) {
    for (const output of cell.outputs || []) {
      if (pictures.length >= limit) return pictures;
      for (const type of ["image/png", "image/jpeg"]) {
        const data = output.data?.[type];
        if (!data) continue;
        try {
          const picture = await shrinkPicture(bytesToBlob(base64ToBytes(joinText(data)), type));
          if (picture) pictures.push(picture);
        } catch {
        }
        break;
      }
    }
  }

  if (pictures.length > 0) return pictures;

  const code = cells
    .filter((cell) => cell.cell_type === "code")
    .map((cell) => joinText(cell.source).trimEnd())
    .filter(Boolean)
    .join("\n\n");
  const picture = code ? await codePicture(fileName, code) : null;
  return picture ? [picture] : [];
}

/**
 * Up to 4 pictures from these files, in the order of the files. Never throws: a file that cannot be
 * read gives no picture. files come from savePreviews (new post files or an existing post's files).
 */
export async function makePreviews(files: { name: string; type?: string | null; blob: Blob }[]): Promise<PreviewPicture[]> {
  const pictures: PreviewPicture[] = [];

  for (let index = 0; index < files.length; index++) {
    const room = MAX_PREVIEWS - pictures.length;
    if (room <= 0) break;
    const { name, type, blob } = files[index];
    const kind = previewKind(name, type);
    if (!kind) continue;

    try {
      if (kind === "pdf") {
        for (const page of await pdfPages(blob, room)) {
          pictures.push({ blob: page.blob, pageNumber: page.pageNumber, sourceIndex: index });
        }
        continue;
      }

      let made: Blob[] = [];
      if (kind === "office") made = await picturesInZip(blob, /^(word|ppt|xl)\/media\/|^Pictures\//, room);
      else if (kind === "archive") made = await picturesInZip(blob, /./, room);
      else if (kind === "notebook") made = await notebookPictures(name, blob, room);
      else {
        const picture = await codePicture(name, await readText(blob, MAX_TEXT_BYTES));
        if (picture) made = [picture];
      }

      for (const picture of made.slice(0, room)) {
        pictures.push({ blob: picture, pageNumber: null, sourceIndex: index });
      }
    } catch (error) {
      if (process.env.NODE_ENV !== "production") console.warn("PREVIEW FAILED:", name, error);
    }
  }

  return pictures;
}

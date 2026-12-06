import { extractImages, extractText, getDocumentProxy, getMeta } from "unpdf";
import { flattenOutline, type OutlineEntry } from "./outline";
import { planChapters, type ChapterDraft } from "./chapters";

export interface ExtractedBook {
  title: string;
  pageCount: number;
  chapters: ChapterDraft[];
  /** Small JPEG of the cover as a data URL, when the PDF has one. */
  cover: string | null;
}

type Pdf = Awaited<ReturnType<typeof getDocumentProxy>>;

/** The PDF's bookmarks as page-indexed entries, or null when absent or unreadable. */
async function readOutline(pdf: Pdf): Promise<OutlineEntry[] | null> {
  try {
    const items = flattenOutline((await pdf.getOutline()) as never);
    const entries: OutlineEntry[] = [];
    for (const { title, dest } of items) {
      try {
        const resolved = typeof dest === "string" ? await pdf.getDestination(dest) : (dest as unknown[]);
        if (!resolved?.[0]) continue;
        const ref = resolved[0];
        const pageIndex = typeof ref === "number" ? ref : await pdf.getPageIndex(ref as never);
        entries.push({ title, pageIndex });
      } catch { /* skip entries that don't resolve */ }
    }
    return entries.length ? entries : null;
  } catch {
    return null;
  }
}

/** The first portrait picture on the opening pages, shrunk to a cover-sized JPEG. */
async function readCover(pdf: Pdf, pageCount: number): Promise<string | null> {
  try {
    const sharp = (await import("sharp")).default;
    for (let page = 1; page <= Math.min(3, pageCount); page++) {
      for (const img of await extractImages(pdf, page).catch(() => [])) {
        const { width, height, data } = img;
        const channels = Math.round(data.length / (width * height));
        if (width < 300 || height < width * 1.1 || (channels !== 3 && channels !== 4)) continue;
        const jpeg = await sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: channels as 3 | 4 } })
          .resize({ width: 400, withoutEnlargement: true })
          .flatten({ background: "#ffffff" })
          .jpeg({ quality: 78, mozjpeg: true })
          .toBuffer();
        return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
      }
    }
  } catch { /* a missing cover is fine */ }
  return null;
}

export async function extractBook(bytes: Uint8Array): Promise<ExtractedBook> {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  const meta = await getMeta(pdf).catch(() => null);
  const info = (meta?.info ?? {}) as { Title?: unknown };
  const title = typeof info.Title === "string" ? info.Title.trim() : "";
  const chapters = planChapters(text, await readOutline(pdf));
  return { title, pageCount: text.length, chapters, cover: chapters.length ? await readCover(pdf, text.length) : null };
}

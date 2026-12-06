import { extractText, getDocumentProxy, getMeta } from "unpdf";
import { flattenOutline, type OutlineEntry } from "./outline";
import { planChapters, type ChapterDraft } from "./chapters";

export interface ExtractedBook {
  title: string;
  pageCount: number;
  chapters: ChapterDraft[];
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

export async function extractBook(bytes: Uint8Array): Promise<ExtractedBook> {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  const meta = await getMeta(pdf).catch(() => null);
  const info = (meta?.info ?? {}) as { Title?: unknown };
  const title = typeof info.Title === "string" ? info.Title.trim() : "";
  const chapters = planChapters(text, await readOutline(pdf));
  return { title, pageCount: text.length, chapters };
}

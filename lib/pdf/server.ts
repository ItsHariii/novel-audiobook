import "server-only";
import { extractText, getDocumentProxy, getMeta } from "unpdf";
import { adminSupabase, check, HttpError } from "@/lib/supabase/server";
import type { Chapter } from "@/lib/types";
import { pageParagraphs, parsePdfUrl, pdfChapterUrl, splitChapters } from "./split";

export const PDF_BUCKET = "pdf-uploads";

export async function ingestPdf(userId: string, id: string, path: string) {
  if (!path.startsWith(`${userId}/`)) throw new HttpError(403, "Upload not found");
  const db = adminSupabase();
  const { data: file, error } = await db.storage.from(PDF_BUCKET).download(path);
  if (error || !file) throw new HttpError(404, "Upload not found. Please try again.");
  try {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: false });
    const meta = await getMeta(pdf).catch(() => null);
    const chapters = splitChapters(text.map(pageParagraphs));
    if (!chapters.length) throw new HttpError(422, "This PDF has no selectable text (it may be scanned). Try a text-based PDF.");
    const info = (meta?.info ?? {}) as { Title?: unknown };
    const title = (typeof info.Title === "string" && info.Title.trim()) || "";
    const row = check(await db.from("pdf_books").insert({
      id, user_id: userId, title: title.slice(0, 200) || "Untitled PDF", page_count: text.length, chapter_count: chapters.length,
    }).select().single());
    check(await db.from("pdf_chapters").insert(chapters.map((c, i) => ({ book_id: id, ordinal: i, label: c.label, paragraphs: c.paragraphs }))));
    return { id, title: row.title as string, chapters: chapters.length, url: pdfChapterUrl(id, 0) };
  } finally {
    await db.storage.from(PDF_BUCKET).remove([path]).catch(() => {});
  }
}

/** Resolver used by the shared chapter loader for pdf.tome.invalid URLs. */
export async function fetchPdfChapter(url: string): Promise<Chapter> {
  const ref = parsePdfUrl(url);
  if (!ref) throw new Error("Invalid PDF chapter link");
  const db = adminSupabase();
  const book = check(await db.from("pdf_books").select("title, chapter_count").eq("id", ref.bookId).maybeSingle());
  if (!book) throw new Error("PDF not found");
  const ch = check(await db.from("pdf_chapters").select("label, paragraphs").eq("book_id", ref.bookId).eq("ordinal", ref.ordinal).maybeSingle());
  if (!ch) throw new Error("PDF chapter not found");
  return {
    bookId: ref.bookId,
    url,
    title: book.title,
    bookTitle: book.title,
    chapterLabel: ch.label,
    paragraphs: ch.paragraphs as string[],
    prevUrl: ref.ordinal > 0 ? pdfChapterUrl(ref.bookId, ref.ordinal - 1) : null,
    nextUrl: ref.ordinal + 1 < book.chapter_count ? pdfChapterUrl(ref.bookId, ref.ordinal + 1) : null,
    source: "PDF",
  };
}

/** Pure text helpers for turning PDF pages into narratable chapters. */

export const PDF_HOST = "pdf.tome.invalid";
const TARGET_CHARS = 14_000;
const MAX_CHAPTER_PAGES = 15;

export const pdfChapterUrl = (bookId: string, ordinal: number) => `https://${PDF_HOST}/${bookId}/${ordinal}`;

export function parsePdfUrl(url: string): { bookId: string; ordinal: number } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.hostname !== PDF_HOST) return null;
  const m = /^\/([\da-f-]{36})\/(\d{1,5})$/i.exec(u.pathname);
  return m ? { bookId: m[1], ordinal: Number(m[2]) } : null;
}

/** Page text → paragraphs. Re-joins hard-wrapped lines, drops page numbers. */
export function pageParagraphs(text: string): string[] {
  const blocks = text.replace(/\r/g, "").replace(/-\n(?=[a-z])/g, "").split(/\n\s*\n/);
  const out: string[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    // Many PDFs have no blank lines; split where a line ends a sentence and is short.
    let cur = "";
    for (const line of lines) {
      cur = cur ? `${cur} ${line}` : line;
      if (/[.!?"”’)]$/.test(line) && line.length < 45 && cur.length > 200) { out.push(cur); cur = ""; }
    }
    if (cur) out.push(cur);
  }
  return out.filter((p) => !/^\d{1,4}$/.test(p) && p.replace(/\W/g, "").length > 0);
}

export interface PdfChapter { label: string; paragraphs: string[] }

/** Group pages into chapters of ~TARGET_CHARS, never more than MAX_CHAPTER_PAGES pages. */
export function splitChapters(pages: string[][]): PdfChapter[] {
  const chapters: PdfChapter[] = [];
  let cur: string[] = [];
  let chars = 0, start = 0, count = 0;
  const flush = (end: number) => {
    if (!cur.length) return;
    chapters.push({ label: start === end ? `Page ${start}` : `Pages ${start}–${end}`, paragraphs: cur });
    cur = []; chars = 0; count = 0;
  };
  pages.forEach((paras, i) => {
    if (!paras.length) return;
    if (!cur.length) start = i + 1;
    cur.push(...paras);
    chars += paras.reduce((n, p) => n + p.length, 0);
    count++;
    if (chars >= TARGET_CHARS || count >= MAX_CHAPTER_PAGES) flush(i + 1);
  });
  if (cur.length) flush(pages.length);
  return chapters;
}

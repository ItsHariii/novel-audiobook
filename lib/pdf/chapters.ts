/** Pure planning of a PDF's chapters: outline → chapters, with page numbers kept per paragraph. */
import { pageParagraphs } from "./split";
import { parseNumber, parseOutlineTitle, type OutlineEntry } from "./outline";

export interface ChapterDraft {
  label: string;
  eyebrow: string;
  part?: string;
  paragraphs: string[];
  /** 1-based PDF page of each paragraph. */
  pages: number[];
  startPage: number;
  endPage: number;
}

const MIN_CHARS = 200;
const MIN_NAMED_CHARS = 400;
const KEEP_SHORT = /^(?:prologue|epilogue|interlude|preface|foreword|introduction|afterword)\b/i;
const SUBSPLIT_CHARS = 60_000;
const SUBSPLIT_TARGET = 30_000;
const SIZE_TARGET = 14_000;
const SIZE_MAX_PAGES = 15;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const lineKey = (s: string) => s.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();

/** NFKC (ligatures), and drop short lines that repeat at the edges of many pages (running heads, page numbers). */
export function cleanPages(raw: string[]): string[] {
  const pages = raw.map((t) => t.normalize("NFKC").replace(/\r/g, "").split("\n"));
  const textPages = pages.filter((l) => l.join("").trim().length > 0).length;
  const counts = new Map<string, number>();
  const edges = (lines: string[]) => {
    const trimmed = lines.map((l, i) => ({ l: l.trim(), i })).filter((x) => x.l);
    return [...trimmed.slice(0, 2), ...trimmed.slice(-2)];
  };
  for (const lines of pages) {
    for (const key of new Set(edges(lines).filter((e) => e.l.length <= 60).map((e) => lineKey(e.l)))) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const threshold = Math.max(4, Math.ceil(textPages * 0.3));
  const noisy = new Set([...counts].filter(([, n]) => n >= threshold).map(([k]) => k));
  return pages.map((lines) => {
    if (!noisy.size) return lines.join("\n");
    const drop = new Set(edges(lines).filter((e) => e.l.length <= 60 && noisy.has(lineKey(e.l))).map((e) => e.i));
    return lines.filter((_, i) => !drop.has(i)).join("\n");
  });
}

/** Remove the printed chapter heading ("4", "THE GIFT") from the top of a chapter's first page. */
export function stripHeading(lines: string[], title: string): string[] {
  const titleKey = norm(title);
  let i = 0;
  let seen = 0;
  while (i < lines.length && seen < 6) {
    const line = lines[i].trim();
    if (!line) { i++; continue; }
    seen++;
    const n = norm(line);
    const numberLine = /^(?:chapter\s+)?\d{1,4}$/i.test(line) || /^(?:chapter\s+)?[IVXLC]{1,6}$/.test(line);
    const titleLine = titleKey.length > 0 && n.length > 0 && titleKey.includes(n);
    if (!numberLine && !titleLine) break;
    i++;
  }
  return lines.slice(i);
}

interface Para { text: string; page: number }

/** A paragraph cut by a page break continues on the next page: join them, keeping the first page. */
export function mergeAcrossPages(paras: Para[]): Para[] {
  const out: Para[] = [];
  for (const p of paras) {
    const prev = out[out.length - 1];
    if (prev && prev.page !== p.page && !/[.!?…:;"”’)\]—-]$/.test(prev.text) && /^[a-z]/.test(p.text)) {
      prev.text = `${prev.text} ${p.text}`;
    } else {
      out.push({ ...p });
    }
  }
  return out;
}

function collect(pages: string[], from: number, to: number, title: string, strip: boolean): Para[] {
  const paras: Para[] = [];
  for (let p = from; p <= to && p < pages.length; p++) {
    let text = pages[p];
    if (strip && p === from) text = stripHeading(text.split("\n"), title).join("\n");
    for (const t of pageParagraphs(text)) paras.push({ text: t, page: p + 1 });
  }
  return mergeAcrossPages(paras);
}

function toDrafts(base: { label: string; eyebrow: string; part?: string }, paras: Para[]): ChapterDraft[] {
  const total = paras.reduce((n, p) => n + p.text.length, 0);
  const groups: Para[][] = [];
  if (total > SUBSPLIT_CHARS) {
    let cur: Para[] = [];
    let chars = 0;
    for (const p of paras) {
      cur.push(p);
      chars += p.text.length;
      if (chars >= SUBSPLIT_TARGET) { groups.push(cur); cur = []; chars = 0; }
    }
    if (cur.length) groups.push(cur);
  } else groups.push(paras);
  return groups.map((g, i) => ({
    ...base,
    label: i === 0 ? base.label : `${base.label} (cont.)`,
    paragraphs: g.map((p) => p.text),
    pages: g.map((p) => p.page),
    startPage: g[0].page,
    endPage: g[g.length - 1].page,
  }));
}

/** Chapters from a table of contents. `pages` must already be cleaned. */
export function planFromOutline(pages: string[], entries: OutlineEntry[]): ChapterDraft[] {
  const sorted = entries
    .filter((e) => e.pageIndex >= 0 && e.pageIndex < pages.length)
    .map((e, order) => ({ ...e, order }))
    .sort((a, b) => a.pageIndex - b.pageIndex || a.order - b.order);
  const drafts: ChapterDraft[] = [];
  let part: string | undefined;
  sorted.forEach((entry, i) => {
    const parsed = parseOutlineTitle(entry.title);
    if (parsed.kind === "part") { part = parsed.title; return; }
    if (parsed.kind === "skip") return;
    const next = sorted.slice(i + 1).find((e) => e.pageIndex > entry.pageIndex);
    const end = next ? next.pageIndex - 1 : pages.length - 1;
    const paras = collect(pages, entry.pageIndex, end, parsed.title, true);
    const chars = paras.reduce((n, p) => n + p.text.length, 0);
    if (chars < MIN_CHARS) return;
    if (parsed.kind === "named" && chars < MIN_NAMED_CHARS && !KEEP_SHORT.test(parsed.title)) return;
    const base = parsed.kind === "chapter"
      ? { label: parsed.title ? `Chapter ${parsed.number}: ${parsed.title}` : `Chapter ${parsed.number}`, eyebrow: `Chapter ${parsed.number}`, part }
      : { label: parsed.title, eyebrow: parsed.title, part: drafts.length ? undefined : part };
    drafts.push(...toDrafts(base, paras));
  });
  return drafts;
}

/** No usable outline: find chapters by their printed headings ("4" / "THE GIFT" at the top of a page). */
export function detectHeadings(pages: string[]): OutlineEntry[] {
  const found: Array<OutlineEntry & { n: number }> = [];
  pages.forEach((text, pageIndex) => {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 3);
    const m = /^(?:chapter\s+)?(\d{1,3}|[IVXLC]{1,6})$/i.exec(lines[0] ?? "");
    if (!m) return;
    const n = parseNumber(/^\d/.test(m[1]) ? m[1] : m[1].toUpperCase());
    const heading = lines[1];
    if (n === null || !heading || heading.length > 60) return;
    found.push({ title: `${n}: ${heading}`, pageIndex, n });
  });
  // Real chapter numbering climbs; anything else is noise.
  const run: typeof found = [];
  for (const f of found) {
    const last = run[run.length - 1];
    if (!last || f.n === last.n + 1) run.push(f);
  }
  return run.length >= 3 ? run.map(({ title, pageIndex }) => ({ title, pageIndex })) : [];
}

/** Last resort: chapters of roughly equal size. */
export function planBySize(pages: string[]): ChapterDraft[] {
  const drafts: ChapterDraft[] = [];
  let cur: Para[] = [];
  let chars = 0;
  let start = 0;
  let count = 0;
  const flush = (end: number) => {
    if (!cur.length) return;
    const label = start === end ? `Page ${start}` : `Pages ${start}–${end}`;
    const merged = mergeAcrossPages(cur);
    drafts.push({ label, eyebrow: "Pages", paragraphs: merged.map((p) => p.text), pages: merged.map((p) => p.page), startPage: start, endPage: end });
    cur = []; chars = 0; count = 0;
  };
  pages.forEach((text, i) => {
    const paras = pageParagraphs(text).map((t) => ({ text: t, page: i + 1 }));
    if (!paras.length) return;
    if (!cur.length) start = i + 1;
    cur.push(...paras);
    chars += paras.reduce((n, p) => n + p.text.length, 0);
    count++;
    if (chars >= SIZE_TARGET || count >= SIZE_MAX_PAGES) flush(i + 1);
  });
  flush(pages.length);
  return drafts;
}

export function planChapters(rawPages: string[], outline: OutlineEntry[] | null): ChapterDraft[] {
  const pages = cleanPages(rawPages);
  const usable = (outline ?? []).filter((e) => parseOutlineTitle(e.title).kind !== "skip");
  if (usable.length >= 3) {
    const drafts = planFromOutline(pages, outline!);
    if (drafts.length) return drafts;
  }
  const headings = detectHeadings(pages);
  if (headings.length) {
    const drafts = planFromOutline(pages, headings);
    if (drafts.length) return drafts;
  }
  return planBySize(pages);
}

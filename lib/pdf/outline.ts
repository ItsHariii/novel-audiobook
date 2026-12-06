/** Pure helpers for reading a PDF's outline (bookmarks) as a table of contents. */

export interface OutlineEntry {
  title: string;
  /** 0-based index of the page the entry points at. */
  pageIndex: number;
}

export type OutlineKind = "part" | "chapter" | "named" | "skip";

export interface ParsedTitle {
  kind: OutlineKind;
  number?: number;
  /** Chapter title without its number; for parts, "Part I · Slave". */
  title: string;
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
const SKIP = /^(?:cover|front cover|back cover|title page|half[- ]?title|copyright|contents|table of contents|map|maps|praise|also by|newsletter|about the publisher)\b/i;

export function romanToInt(s: string): number | null {
  if (!/^[IVXLC]+$/.test(s)) return null;
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const v = ROMAN[s[i]];
    const next = ROMAN[s[i + 1]] ?? 0;
    total += v < next ? -v : v;
  }
  return total > 0 ? total : null;
}

export function parseNumber(s: string): number | null {
  return /^\d{1,4}$/.test(s) ? Number(s) : romanToInt(s);
}

export function parseOutlineTitle(raw: string): ParsedTitle {
  const t = raw.replace(/\s+/g, " ").trim();
  const part = /^part\s+(\w+)\s*(?:[:.\-–—]\s*(.*))?$/i.exec(t);
  if (part) {
    const name = part[2]?.trim();
    return { kind: "part", title: name ? `Part ${part[1].toUpperCase()} · ${name}` : `Part ${part[1].toUpperCase()}` };
  }
  if (SKIP.test(t)) return { kind: "skip", title: t };
  const numbered = /^(?:[Cc]hapter\s+)?(\d{1,4}|[IVXLC]+)\s*[:.\-–—]\s*(.+)$/.exec(t);
  if (numbered) {
    const number = parseNumber(numbered[1]);
    if (number !== null) return { kind: "chapter", number, title: numbered[2].trim() };
  }
  const bare = /^chapter\s+(\d{1,4}|[IVXLC]+)$/i.exec(t);
  if (bare) {
    const number = parseNumber(bare[1].toUpperCase());
    if (number !== null) return { kind: "chapter", number, title: "" };
  }
  return { kind: "named", title: t };
}

export interface RawOutlineItem {
  title?: string;
  dest?: unknown;
  items?: RawOutlineItem[];
}

/** Depth-first flattening; nested entries (sections inside parts) keep their order. */
export function flattenOutline(items: RawOutlineItem[] | null | undefined): Array<{ title: string; dest: unknown }> {
  const out: Array<{ title: string; dest: unknown }> = [];
  const walk = (list: RawOutlineItem[]) => {
    for (const item of list) {
      if (item.title && item.dest != null) out.push({ title: item.title, dest: item.dest });
      if (item.items?.length) walk(item.items);
    }
  };
  walk(items ?? []);
  return out;
}

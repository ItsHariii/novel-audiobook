const MAX_CHUNK_CHARS = 1500;

export interface ChunkMeta {
  text: string;
  /** Index (in the input array) of the first paragraph in this chunk. */
  first: number;
  /** Index of the last paragraph that contributed to this chunk. */
  last: number;
}

/** Same chunking as `chunkParagraphs`, remembering which input paragraphs each chunk came from. */
export function chunkParagraphsMeta(paragraphs: string[], maxChars = MAX_CHUNK_CHARS): ChunkMeta[] {
  const chunks: ChunkMeta[] = [];
  let current: ChunkMeta | null = null;

  paragraphs.forEach((raw, i) => {
    const para = raw.trim();
    if (!para) return;

    if (para.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = null;
      }
      for (const piece of splitLongParagraph(para, maxChars)) {
        chunks.push({ text: piece, first: i, last: i });
      }
      return;
    }

    if (!current) {
      current = { text: para, first: i, last: i };
    } else if (current.text.length + para.length + 2 <= maxChars) {
      current.text += "\n\n" + para;
      current.last = i;
    } else {
      chunks.push(current);
      current = { text: para, first: i, last: i };
    }
  });

  if (current) chunks.push(current);
  return chunks;
}

export function chunkParagraphs(paragraphs: string[], maxChars = MAX_CHUNK_CHARS): string[] {
  return chunkParagraphsMeta(paragraphs, maxChars).map((c) => c.text);
}

/** First and last source page of each chunk, given one page number per paragraph. */
export function chunkPages(paragraphs: string[], pages: number[], maxChars = MAX_CHUNK_CHARS): Array<{ first: number; last: number }> {
  return chunkParagraphsMeta(paragraphs, maxChars).map((c) => ({
    first: pages[c.first] ?? pages[pages.length - 1] ?? 0,
    last: pages[c.last] ?? pages[pages.length - 1] ?? 0,
  }));
}

/** Page under a point `offset` (0–1) of the way through a chunk. */
export function pageAt(range: { first: number; last: number } | undefined, offset: number): number | null {
  if (!range) return null;
  return range.first + Math.round(Math.max(0, Math.min(1, offset)) * (range.last - range.first));
}

function splitLongParagraph(para: string, maxChars: number): string[] {
  const sentences = para.match(/[^.!?]+[.!?]+["')\]]?\s*|[^.!?]+$/g) ?? [para];
  const out: string[] = [];
  let current = "";

  for (const s of sentences) {
    const sentence = s.trim();
    if (!sentence) continue;

    if (sentence.length > maxChars) {
      if (current) {
        out.push(current);
        current = "";
      }
      for (let i = 0; i < sentence.length; i += maxChars) {
        out.push(sentence.slice(i, i + maxChars));
      }
      continue;
    }

    if (!current) {
      current = sentence;
    } else if (current.length + sentence.length + 1 <= maxChars) {
      current += " " + sentence;
    } else {
      out.push(current);
      current = sentence;
    }
  }

  if (current) out.push(current);
  return out;
}

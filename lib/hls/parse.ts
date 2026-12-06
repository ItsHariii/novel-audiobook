import { pickAdapter, pickCustomFetcher } from "@/lib/adapters";
import type { Chapter } from "@/lib/types";
import { chunkParagraphs } from "@/lib/chunk";
import { cacheKey, getCached, setCached, type CachedChapter } from "./cache";
import { estimateDuration } from "./playlist";
import { publicUrl } from "./public-url";
import { safeFetch, type SafeResponse } from "@/lib/http/safeFetch";
import { parsePdfUrl } from "@/lib/pdf/split";
import { fetchPdfChapter } from "@/lib/pdf/server";

export class ChapterFetchError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function fetchChapterHtml(url: URL): Promise<string> {
  let res: SafeResponse;
  try {
    res = await safeFetch(url);
  } catch (err) {
    throw new ChapterFetchError(`Fetch failed: ${(err as Error).message}`, 502);
  }
  if (!res.ok) {
    throw new ChapterFetchError(`Upstream returned ${res.status}`, 502);
  }
  return res.text();
}

export type ChapterTitles = Pick<Chapter, "title" | "bookTitle" | "chapterLabel" | "source" | "url">;

async function parseChapter(chapterUrl: string): Promise<Chapter> {
  let target: URL;
  try {
    target = new URL(chapterUrl);
  } catch {
    throw new ChapterFetchError("Invalid url", 400);
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    throw new ChapterFetchError("Only http(s) URLs are allowed", 400);
  }
  // Uploaded PDFs live in our own database under a reserved pseudo-host.
  if (parsePdfUrl(target.toString())) {
    try {
      return await fetchPdfChapter(target.toString());
    } catch (err) {
      throw new ChapterFetchError((err as Error).message, 404);
    }
  }
  await publicUrl(target);

  const customFetcher = pickCustomFetcher(target.toString());
  if (customFetcher) {
    try {
      return await customFetcher(target.toString());
    } catch (err) {
      throw new ChapterFetchError(`Fetch failed: ${(err as Error).message}`, 502);
    }
  }
  const html = await fetchChapterHtml(target);
  const adapter = pickAdapter(target.toString());
  return adapter(html, target.toString());
}

/** Lightweight title fetch — tolerates empty bodies (dead sites still yield titles). */
export async function loadChapterTitles(chapterUrl: string): Promise<ChapterTitles> {
  // Reuse a warm chapter cache entry when present (any voice).
  // cacheKey includes voice, so we still parse when cold.
  const chapter = await parseChapter(chapterUrl);
  return {
    url: chapter.url,
    title: chapter.title,
    bookTitle: chapter.bookTitle,
    chapterLabel: chapter.chapterLabel,
    source: chapter.source,
  };
}

export async function loadChapter(
  chapterUrl: string,
  voice: string,
): Promise<{ key: string; cached: CachedChapter }> {
  const key = cacheKey(chapterUrl, voice);
  const existing = getCached(key);
  if (existing) return { key, cached: existing };

  const chapter = await parseChapter(chapterUrl);
  if (chapter.paragraphs.length === 0) {
    throw new ChapterFetchError("Could not find chapter content on the page", 422);
  }
  const chunks = chunkParagraphs(chapter.paragraphs);
  const segments = chunks.map((text) => ({
    text,
    estDuration: estimateDuration(text, voice),
  }));
  const cached = setCached(key, { chapter, voice, segments });
  return { key, cached };
}

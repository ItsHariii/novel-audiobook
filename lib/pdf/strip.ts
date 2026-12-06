/** The run of chapters shown one after another in the PDF reader. */
export interface StripChapter { chapter: { url: string; nextUrl: string | null } }

export type StripStep<T extends StripChapter> = { items: T[]; reset: boolean };

/**
 * How the strip follows `current`:
 * - current already in the strip: keep (scrolling never changes it, and audio
 *   crossing into a chapter that is already on screen must not move the page);
 * - current is the chapter after the last one: append (audio ran on);
 * - anything else (opened another chapter, voice change, …): start over.
 */
export function nextStrip<T extends StripChapter>(items: T[], current: T | null): StripStep<T> {
  if (!current) return { items: items.length ? [] : items, reset: items.length > 0 };
  if (items.some((c) => c.chapter.url === current.chapter.url)) return { items, reset: false };
  const last = items[items.length - 1];
  if (last && last.chapter.nextUrl === current.chapter.url) return { items: [...items, current], reset: false };
  return { items: [current], reset: true };
}

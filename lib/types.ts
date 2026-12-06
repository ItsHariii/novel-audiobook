export interface Chapter {
  bookId?: string;
  url: string;
  title: string;
  paragraphs: string[];
  nextUrl: string | null;
  prevUrl: string | null;
  source: string;
  // Book / novel name (e.g. "Return of the Mount Hua Sect"). Often equals
  // `title` for sites that put the book name in the heading. Used to group
  // chapters in the library.
  bookTitle?: string;
  // Chapter-specific label (e.g. "Chapter 1125 - This Place, This Is Hell.")
  // when distinct from the book title. Display under the book title in the
  // player.
  chapterLabel?: string;
  /** Set for chapters of an uploaded PDF. */
  pdf?: {
    /** "Chapter 4", "Prologue", … shown above the title. */
    eyebrow?: string;
    /** "Part I · Slave" when the chapter sits in a named part. */
    part?: string;
    /** 1-based PDF page of each paragraph (absent for books imported earlier). */
    pages?: number[];
    startPage?: number;
    endPage?: number;
    pageCount: number;
  };
}

export interface ChapterResponse {
  ok: true;
  chapter: Chapter;
}

export interface ChapterError {
  ok: false;
  error: string;
}

"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ReaderPanel, type ReaderSection, type ReaderVisible } from "@/components/player/ReaderPanel";
import type { Chunk, LoadedChapter } from "@/components/player/types";
import { chunkPages, pageAt } from "@/lib/chunk";
import type { StripTail } from "@/lib/pdf/useChapterStrip";
import { ChevronLeftIcon, EqBars, HeadphonesIcon, ListIcon, NextChapterIcon, PauseIcon, PrevChapterIcon, TypeIcon } from "@/components/ui/icons";
import { IconButton } from "@/components/ui/primitives";
import { splitChapterTitle } from "@/lib/library/group";
import type { ReaderPrefs } from "@/components/screens/ReaderSettings";
import type { AudioState } from "@/components/screens/shared";

function minutes(secs: number): string {
  const m = Math.max(1, Math.round(secs / 60));
  return `${m} min`;
}

/**
 * Text on the page. Chrome slides away while you read on and comes back when
 * you scroll up or tap.
 */
export function ReaderScreen(props: {
  chapterKey: string;
  bookTitle: string;
  chapterLabel?: string;
  chapterTitle: string;
  source: string;
  chunks: Chunk[];
  currentChunkIndex: number;
  prefs: ReaderPrefs;
  audio: AudioState;
  followAudio: boolean;
  restorePosition: { chunk: number; offset: number };
  status?: ReactNode;
  /** Listening length of the whole chapter, in seconds at the current speed. */
  totalSeconds: number;
  canPrev: boolean;
  canNext: boolean;
  nextLabel?: string;
  onPosition: (position: { chunk: number; offset: number; sectionKey: string }) => void;
  onPickChunk: (i: number, sectionKey?: string) => void;
  /** PDF books: chapters one after another on the same scroll. */
  strip?: { id: number; items: LoadedChapter[]; tail: StripTail; onExtend: () => void; onRetry: () => void };
  playbackRate?: number;
  onReachedEnd: () => void;
  onBack: () => void;
  onChapters: () => void;
  onPrev: () => void;
  onNext: () => void;
  onListen: () => void;
  onPause: () => void;
  onOpenPlayer: () => void;
  onSettings: () => void;
}) {
  const [chromeHidden, setChromeHidden] = useState(false);
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState<ReaderVisible | null>(null);
  const strip = props.strip;
  const playing = props.audio === "playing";

  const headingOf = (c: { chapterLabel?: string; title: string; pdf?: { eyebrow?: string } } | null) => {
    const full = c ? c.chapterLabel || c.title : props.chapterLabel || props.chapterTitle;
    const { badge, label } = splitChapterTitle(full);
    const eyebrow = badge ? `Chapter ${badge}` : c?.pdf ? (c.pdf.eyebrow && c.pdf.eyebrow !== full ? c.pdf.eyebrow : "") : props.source;
    return { full, eyebrow, heading: badge ? (label !== full ? label : props.bookTitle) : full };
  };

  // The chapter in view; without a strip that is simply the open one.
  const seen = strip?.items.find((c) => c.chapter.url === visible?.sectionKey) ?? strip?.items[0];
  const top = headingOf(seen?.chapter ?? null);

  const sections = useMemo<ReaderSection[] | undefined>(() => strip?.items.map((item, i) => {
    const { eyebrow, heading } = headingOf(item.chapter);
    const part = item.chapter.pdf?.part;
    const showPart = !!part && part !== strip.items[i - 1]?.chapter.pdf?.part;
    return {
      key: item.chapter.url,
      chunks: item.chunks,
      header: (
        <>
          {showPart && (
            <div className={`font-sans ${i === 0 ? "pt-16" : "pt-24"}`}>
              <p className="eyebrow text-[var(--color-dim)]">{props.bookTitle}</p>
              <p className="mt-3 font-serif text-[40px] font-medium leading-[1.05] tracking-[-0.02em] text-[var(--color-text)]/90">{part}</p>
            </div>
          )}
          <header className={`font-sans pb-8 ${showPart ? "pt-12" : i === 0 ? "pt-16" : "pt-20"}`}>
            {eyebrow && <p className="eyebrow mb-3 text-[var(--color-accent-text)]">{eyebrow}</p>}
            <h1 className="text-balance font-serif text-[28px] font-medium leading-[1.15] tracking-[-0.015em] sm:text-[34px]">{heading}</h1>
            <p className="mt-2 text-[13px] text-[var(--color-dim)]">{props.bookTitle}</p>
            <div className="mt-6 h-px w-16 bg-[var(--color-border-strong)]" />
          </header>
        </>
      ),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [strip?.items, props.bookTitle, props.source]);

  // PDF page under the top edge: interpolated through the chunk it sits in.
  const seenChapter = seen?.chapter;
  const pageRanges = useMemo(
    () => (seenChapter?.pdf?.pages ? chunkPages(seenChapter.paragraphs, seenChapter.pdf.pages) : null),
    [seenChapter],
  );
  const here = visible?.sectionKey === seenChapter?.url ? visible : null;
  const page = pageRanges ? (here ? pageAt(pageRanges[here.chunk], here.offset) : pageRanges[0]?.first ?? null) : null;
  const pageLabel = page && seenChapter?.pdf ? `p. ${page} / ${seenChapter.pdf.pageCount}` : null;

  const fraction = strip ? here?.fraction ?? 0 : progress;
  const totalSeconds = strip && seen ? seen.chunks.reduce((n, c) => n + c.estDuration, 0) / (props.playbackRate || 1) : props.totalSeconds;
  const lastItem = strip?.items[strip.items.length - 1];
  const footer = strip && lastItem ? (
    <div className="mt-16 select-none text-center font-sans text-[12.5px] text-[var(--color-dim)]">
      {lastItem.chapter.nextUrl ? (
        strip.tail === "error" ? (
          <button type="button" onClick={strip.onRetry} className="rounded-full px-4 py-2 font-semibold text-[var(--color-accent-text)] hover:bg-[var(--color-hover)]">Couldn&apos;t load the next chapter · Retry</button>
        ) : <p aria-live="polite">Loading next chapter…</p>
      ) : (
        <>
          <div className="mx-auto mb-4 h-px w-16 bg-[var(--color-border-strong)]" />
          <p className="eyebrow">The end</p>
        </>
      )}
    </div>
  ) : undefined;

  return (
    <section aria-label="Reader" className="relative h-full bg-[var(--color-bg)]">
      <ReaderPanel
        chapterKey={strip ? `strip:${strip.id}` : props.chapterKey}
        chunks={props.chunks}
        sections={sections}
        activeKey={strip ? props.chapterKey : undefined}
        onVisible={strip ? setVisible : undefined}
        onNearEnd={strip ? strip.onExtend : undefined}
        currentChunkIndex={props.currentChunkIndex}
        onPickChunk={props.onPickChunk}
        readerFontSize={props.prefs.fontSize}
        lineHeight={props.prefs.lineHeight}
        face={props.prefs.face}
        margin={props.prefs.margin}
        followAudio={props.followAudio}
        restorePosition={props.restorePosition}
        onPosition={props.onPosition}
        onUserScroll={(dir) => setChromeHidden(dir === "down")}
        onScrollProgress={setProgress}
        chromeHidden={chromeHidden}
        onRevealChrome={() => setChromeHidden(false)}
        canReachEnd={props.canNext && !strip}
        nextLabel={props.nextLabel}
        onReachedEnd={props.onReachedEnd}
        footer={footer}
        header={
          <header className="pb-8 pt-16 font-sans">
            <p className="eyebrow text-[var(--color-accent-text)]">{headingOf(null).eyebrow}</p>
            <h1 className="mt-3 text-balance font-serif text-[28px] font-medium leading-[1.15] tracking-[-0.015em] sm:text-[34px]">{headingOf(null).heading}</h1>
            <p className="mt-2 text-[13px] text-[var(--color-dim)]">{props.bookTitle}</p>
            <div className="mt-6 h-px w-16 bg-[var(--color-border-strong)]" />
          </header>
        }
      />

      {/* Page number sits quietly in the corner while chrome is away. */}
      {pageLabel && (
        <p aria-hidden className={`tabular pointer-events-none absolute right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+10px)] text-[11px] font-medium text-[var(--color-dim)]/70 transition-opacity ${chromeHidden ? "opacity-100" : "opacity-0"}`}>
          {pageLabel}
        </p>
      )}

      {/* Hairline progress shows while chrome is away. */}
      <div aria-hidden className={`pointer-events-none absolute inset-x-0 bottom-[env(safe-area-inset-bottom,0px)] h-[2px] transition-opacity ${chromeHidden ? "opacity-100" : "opacity-0"}`}>
        <div className="h-full bg-[var(--color-accent)]" style={{ width: `${fraction * 100}%` }} />
      </div>

      <div className={`pt-safe absolute inset-x-0 top-0 z-10 border-b border-[var(--color-border)] bg-[var(--color-nav)] backdrop-blur-xl transition duration-200 ${
        chromeHidden ? "pointer-events-none -translate-y-full opacity-0" : ""
      }`} aria-hidden={chromeHidden || undefined}>
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-1 px-2">
          <IconButton label="Back" onClick={props.onBack}><ChevronLeftIcon size={22} /></IconButton>
          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-[13.5px] font-semibold leading-tight">{top.full}</p>
            <p className="truncate text-[11.5px] leading-tight text-[var(--color-dim)]">{props.bookTitle}</p>
          </div>
          <IconButton label="Chapters" onClick={props.onChapters}><ListIcon size={20} /></IconButton>
        </div>
        {props.status && <div className="mx-auto max-w-3xl px-4 pb-2.5">{props.status}</div>}
      </div>

      <div className={`pb-safe absolute inset-x-0 bottom-0 z-10 border-t border-[var(--color-border)] bg-[var(--color-nav)] backdrop-blur-xl transition duration-200 ${
        chromeHidden ? "pointer-events-none translate-y-full opacity-0" : ""
      }`} aria-hidden={chromeHidden || undefined}>
        <div className="mx-auto max-w-3xl px-4 pt-3">
          <div className="tabular flex items-center gap-3 text-[11px] font-medium text-[var(--color-dim)]">
            <span className={pageLabel ? "w-[88px] whitespace-nowrap" : "w-9"}>{pageLabel ?? `${Math.round(fraction * 100)}%`}</span>
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--color-border)]">
              <div className="h-full rounded-full bg-[var(--color-accent)]" style={{ width: `${fraction * 100}%` }} />
            </div>
            <span className="w-14 text-right">{minutes(totalSeconds * (1 - fraction))} left</span>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <IconButton label="Previous chapter" onClick={props.onPrev} disabled={!props.canPrev}><PrevChapterIcon size={20} /></IconButton>
            {playing ? (
              <div className="flex h-12 min-w-0 flex-1 items-center gap-1 rounded-[14px] bg-[var(--color-accent-soft)] pl-1">
                <button type="button" onClick={props.onOpenPlayer} className="flex h-full min-w-0 flex-1 items-center justify-center gap-2.5 text-[14px] font-semibold text-[var(--color-accent-text)]">
                  <EqBars />Now playing
                </button>
                <button type="button" onClick={props.onPause} aria-label="Pause" className="grid h-12 w-12 place-items-center rounded-[14px] text-[var(--color-accent-text)]">
                  <PauseIcon size={18} />
                </button>
              </div>
            ) : (
              <button type="button" onClick={props.onListen} disabled={props.audio === "preparing" || props.audio === "failed"}
                className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-[14px] bg-[var(--color-accent)] px-4 text-[14.5px] font-semibold text-[var(--color-on-accent)] transition hover:bg-[var(--color-accent-hover)] disabled:bg-[var(--color-panel-2)] disabled:text-[var(--color-dim)]">
                <HeadphonesIcon size={18} />
                {props.audio === "preparing" ? "Preparing audio…" : "Listen from here"}
              </button>
            )}
            <IconButton label="Reading settings" onClick={props.onSettings}><TypeIcon size={21} /></IconButton>
            <IconButton label="Next chapter" onClick={props.onNext} disabled={!props.canNext}><NextChapterIcon size={20} /></IconButton>
          </div>
        </div>
      </div>
    </section>
  );
}

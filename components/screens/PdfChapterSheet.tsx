"use client";

import { useEffect, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { splitChapterTitle } from "@/lib/library/group";
import { authorizedFetch } from "@/lib/supabase/browser";

interface Entry { url: string; label: string; eyebrow: string | null; part: string | null; startPage: number | null }

const cache = new Map<string, Entry[]>();

/** A PDF book's chapters, grouped under their parts. */
export function PdfChapterSheet(props: { open: boolean; bookId?: string; currentUrl: string; onClose: () => void; onPick: (url: string) => void }) {
  const { open, bookId } = props;
  const [entries, setEntries] = useState<Entry[] | null>(bookId ? cache.get(bookId) ?? null : null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open || !bookId) return;
    const hit = cache.get(bookId);
    if (hit) { setEntries(hit); return; }
    let live = true;
    setFailed(false);
    authorizedFetch(`/api/pdf/${bookId}/chapters`).then((r) => r.json()).then((d) => {
      if (!live) return;
      if (!d.ok) throw new Error(d.error);
      cache.set(bookId, d.chapters);
      setEntries(d.chapters);
    }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [open, bookId]);

  let lastPart: string | null | undefined;
  return (
    <Sheet open={open} onClose={props.onClose} label="Chapters">
      <h2 className="font-serif text-[24px] font-medium">Chapters</h2>
      <div className="-mx-2 mt-3 max-h-[60dvh] overflow-y-auto overscroll-contain px-2">
        {failed && <p role="alert" className="py-6 text-sm text-[var(--color-muted)]">Couldn&apos;t load the chapters. Close and try again.</p>}
        {!entries && !failed && <p className="py-6 text-sm text-[var(--color-dim)]">Loading…</p>}
        {entries?.map((e) => {
          const showPart = e.part && e.part !== lastPart;
          lastPart = e.part;
          const { badge, label } = splitChapterTitle(e.label);
          const current = e.url === props.currentUrl;
          return (
            <div key={e.url}>
              {showPart && <p className="eyebrow px-3 pb-1 pt-5 text-[var(--color-dim)]">{e.part}</p>}
              <button
                type="button"
                onClick={() => props.onPick(e.url)}
                aria-current={current || undefined}
                className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[14.5px] hover:bg-[var(--color-hover)] ${current ? "bg-[var(--color-accent-soft)] font-semibold text-[var(--color-accent-text)]" : ""}`}
              >
                <span className="tabular w-8 shrink-0 text-[12.5px] text-[var(--color-dim)]">{badge ?? ""}</span>
                <span className="min-w-0 flex-1 truncate">{badge ? label : e.label}</span>
                {e.startPage != null && <span className="tabular shrink-0 text-[12px] text-[var(--color-dim)]">p. {e.startPage}</span>}
              </button>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

"use client";

import { useCallback, useReducer, useRef } from "react";
import { nextStrip, type StripChapter } from "./strip";

export type StripTail = "idle" | "loading" | "error";

/**
 * Chapters that follow `current` on the same scroll, so the page keeps going
 * instead of stopping at a chapter's end. Only text is fetched for them: audio
 * belongs to `current` alone.
 */
export function useChapterStrip<T extends StripChapter>(current: T | null, enabled: boolean, fetchNext: (url: string) => Promise<T>) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const state = useRef<{ id: number; items: T[]; tail: StripTail; loading: string | null }>({ id: 0, items: [], tail: "idle", loading: null });
  const generation = useRef(0);

  // Derived during render so the first frame after `current` changes already
  // shows the right chapters (an effect would flash the old strip).
  const step = nextStrip(enabled ? state.current.items : [], enabled ? current : null);
  if (step.items !== state.current.items) {
    if (step.reset) {
      state.current = { id: state.current.id + 1, items: step.items, tail: "idle", loading: null };
      generation.current++;
    } else state.current = { ...state.current, items: step.items };
  }

  const extend = useCallback(async (retry?: boolean) => {
    const s = state.current;
    // Scrolling near the end calls this constantly: after a failure wait for an explicit retry.
    if (s.tail === "error" && retry !== true) return;
    const last = s.items[s.items.length - 1];
    const url = last?.chapter.nextUrl;
    if (!url || s.loading === url || s.items.some((c) => c.chapter.url === url)) return;
    const mine = generation.current;
    s.loading = url;
    s.tail = "loading";
    rerender();
    try {
      const next = await fetchNext(url);
      if (mine !== generation.current) return;
      state.current = { ...state.current, items: [...state.current.items, next], tail: "idle", loading: null };
    } catch {
      if (mine !== generation.current) return;
      state.current = { ...state.current, tail: "error", loading: null };
    }
    rerender();
  }, [fetchNext]);

  const { id, items, tail } = state.current;
  return { id, items, tail, extend };
}

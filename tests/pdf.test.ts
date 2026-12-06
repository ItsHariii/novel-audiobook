import assert from "node:assert/strict";
import test from "node:test";
import { pageParagraphs, parsePdfUrl, pdfChapterUrl, splitChapters } from "../lib/pdf/split";

const id = "123e4567-e89b-12d3-a456-426614174000";

test("pdf chapter urls round-trip", () => {
  assert.deepEqual(parsePdfUrl(pdfChapterUrl(id, 7)), { bookId: id, ordinal: 7 });
  assert.equal(parsePdfUrl("https://example.com/x/1"), null);
  assert.equal(parsePdfUrl(`https://pdf.tome.invalid/${id}/abc`), null);
});

test("page text becomes paragraphs without page numbers or hyphen breaks", () => {
  const out = pageParagraphs("A long sen-\ntence here.\n\n12\n\nSecond block\nwraps lines.");
  assert.deepEqual(out, ["A long sentence here.", "Second block wraps lines."]);
});

test("pages group into bounded chapters", () => {
  const page = ["x".repeat(5000)];
  const chapters = splitChapters([page, page, page, page, page, page, page]);
  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].label, "Pages 1–3");
  assert.equal(chapters.at(-1)!.label, "Page 7");
});

import { chunkPages, chunkParagraphs, chunkParagraphsMeta, pageAt } from "../lib/chunk";
import { cleanPages, detectHeadings, mergeAcrossPages, planChapters, planFromOutline, stripHeading } from "../lib/pdf/chapters";
import { flattenOutline, parseOutlineTitle } from "../lib/pdf/outline";

const body = (word: string, n = 30) => Array.from({ length: n }, (_, i) => `${word} sentence number ${i} runs on for a while.`).join(" ");

test("outline titles parse into parts, chapters and named sections", () => {
  assert.deepEqual(parseOutlineTitle("4: The Gift"), { kind: "chapter", number: 4, title: "The Gift" });
  assert.deepEqual(parseOutlineTitle("Chapter XII - Storm"), { kind: "chapter", number: 12, title: "Storm" });
  assert.deepEqual(parseOutlineTitle("Part I: Slave"), { kind: "part", title: "Part I · Slave" });
  assert.equal(parseOutlineTitle("Prologue").kind, "named");
  assert.equal(parseOutlineTitle("Copyright").kind, "skip");
});

test("flattenOutline keeps nested order and drops entries without a destination", () => {
  const flat = flattenOutline([{ title: "A", dest: 1, items: [{ title: "B", dest: 2 }, { title: "C" }] }, { title: "D", dest: 3 }]);
  assert.deepEqual(flat.map((f) => f.title), ["A", "B", "D"]);
});

test("stripHeading removes the number and wrapped title but not the body", () => {
  assert.deepEqual(stripHeading(["4", "THE GIFT", "As the boxes come down."], "The Gift"), ["As the boxes come down."]);
  assert.deepEqual(stripHeading(["7", "THE LONG", "WAY HOME", "Body text."], "The Long Way Home"), ["Body text."]);
  assert.deepEqual(stripHeading(["Body starts here."], "The Gift"), ["Body starts here."]);
});

test("cleanPages drops running headers and page numbers", () => {
  const pages = Array.from({ length: 10 }, (_, i) => `MY BOOK\n${body("p" + i, 6)}\n${i + 1}`);
  const out = cleanPages(pages);
  assert.ok(out.every((p) => !p.includes("MY BOOK")));
  assert.ok(out.every((p) => !/\n\d+$/.test(p)));
});

test("mergeAcrossPages joins a paragraph cut by a page break", () => {
  const merged = mergeAcrossPages([{ text: "He walked to the", page: 3 }, { text: "door and left.", page: 4 }, { text: "New one.", page: 4 }]);
  assert.deepEqual(merged, [{ text: "He walked to the door and left.", page: 3 }, { text: "New one.", page: 4 }]);
});

test("planFromOutline: chapters span to the next entry, parts attach, front matter and empty pages are skipped", () => {
  const pages = ["", "", "Copyright text", "PART I\nSLAVE\nepigraph only", `1\nFIRST\n${body("a")}`, body("b"), `2\nSECOND\n${body("c")}`, `PART II\nREBORN`, `3\nTHIRD\n${body("d")}`];
  const entries = [
    { title: "Copyright", pageIndex: 2 }, { title: "Part I: Slave", pageIndex: 3 }, { title: "1: First", pageIndex: 4 },
    { title: "2: Second", pageIndex: 6 }, { title: "Part II: Reborn", pageIndex: 7 }, { title: "3: Third", pageIndex: 8 },
  ];
  const chapters = planFromOutline(pages, entries);
  assert.deepEqual(chapters.map((c) => [c.label, c.part, c.startPage, c.endPage]), [
    ["Chapter 1: First", "Part I · Slave", 5, 6],
    ["Chapter 2: Second", "Part I · Slave", 7, 7],
    ["Chapter 3: Third", "Part II · Reborn", 9, 9],
  ]);
  assert.ok(chapters.every((c) => c.paragraphs.length === c.pages.length));
  assert.ok(!chapters[0].paragraphs[0].startsWith("1 FIRST"));
});

test("planChapters falls back to printed headings, then to size", () => {
  const titles = ["Alpha", "Beta", "Gamma", "Delta"];
  const pages = [1, 2, 3, 4].flatMap((n) => [`${n}\n${titles[n - 1].toUpperCase()}\n${body("x" + n)}`, ...Array.from({ length: 7 }, (_, i) => body(`y${n}${i}`))]);
  assert.equal(detectHeadings(pages).length, 4);
  const byHeading = planChapters(pages, null);
  assert.equal(byHeading.length, 4);
  assert.equal(byHeading[2].eyebrow, "Chapter 3");
  const bySize = planChapters([body("p"), body("q")], null);
  assert.equal(bySize[0].eyebrow, "Pages");
  assert.deepEqual([bySize[0].startPage, bySize[0].endPage], [1, 2]);
});

test("chunkParagraphsMeta matches chunkParagraphs and tracks source paragraphs", () => {
  const paras = ["a".repeat(700), "b".repeat(700), "c".repeat(700), "", "d".repeat(2000)];
  assert.deepEqual(chunkParagraphsMeta(paras).map((c) => c.text), chunkParagraphs(paras));
  const meta = chunkParagraphsMeta(paras);
  assert.deepEqual([meta[0].first, meta[0].last, meta[1].first, meta[1].last], [0, 1, 2, 2]);
  assert.equal(meta[2].first, 4);
});

test("chunkPages and pageAt map chunks to PDF pages", () => {
  const paras = ["a".repeat(700), "b".repeat(700), "c".repeat(700)];
  const ranges = chunkPages(paras, [5, 6, 6]);
  assert.deepEqual(ranges, [{ first: 5, last: 6 }, { first: 6, last: 6 }]);
  assert.equal(pageAt(ranges[0], 0), 5);
  assert.equal(pageAt(ranges[0], 0.9), 6);
  assert.equal(pageAt(undefined, 0.5), null);
});

import { nextStrip } from "../lib/pdf/strip";

const ch = (url: string, nextUrl: string | null) => ({ chapter: { url, nextUrl } });

test("nextStrip keeps, appends or resets", () => {
  const a = ch("a", "b"), b = ch("b", "c"), c = ch("c", null);
  assert.deepEqual(nextStrip([a, b], a), { items: [a, b], reset: false });
  assert.deepEqual(nextStrip([a, b], b), { items: [a, b], reset: false });
  assert.deepEqual(nextStrip([a, b], c), { items: [a, b, c], reset: false });
  assert.deepEqual(nextStrip([a], c), { items: [c], reset: true });
  assert.deepEqual(nextStrip([], a), { items: [a], reset: true });
  assert.deepEqual(nextStrip([a], null), { items: [], reset: true });
});

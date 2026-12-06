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

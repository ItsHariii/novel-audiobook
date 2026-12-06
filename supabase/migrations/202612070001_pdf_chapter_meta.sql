-- Real chapters and page numbers for uploaded PDFs. All nullable: books
-- imported before this keep working (without page numbers).
alter table public.pdf_chapters
  add column pages jsonb,          -- 1-based PDF page per paragraph, parallel to paragraphs
  add column start_page integer,
  add column end_page integer,
  add column eyebrow text,         -- 'Chapter 4', 'Prologue', 'Pages 1–3'
  add column part text;            -- 'Part I · Slave'

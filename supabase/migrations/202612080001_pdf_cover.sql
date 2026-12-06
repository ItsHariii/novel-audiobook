-- Cover picture of an uploaded PDF: a small JPEG (about 40 KB) as a data URL.
alter table public.pdf_books add column cover text;

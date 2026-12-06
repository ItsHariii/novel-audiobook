-- PDFs the user opens. Text is extracted once on upload and served to the
-- reader/narration pipeline as ordinary chapters; the original file is only a
-- temporary upload and is deleted after extraction.
create table public.pdf_books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  title text not null,
  page_count integer not null,
  chapter_count integer not null,
  created_at timestamptz not null default now()
);
create table public.pdf_chapters (
  book_id uuid not null references public.pdf_books on delete cascade,
  ordinal integer not null,
  label text not null,
  paragraphs jsonb not null,
  primary key (book_id, ordinal)
);
alter table public.pdf_books enable row level security;
alter table public.pdf_chapters enable row level security;
revoke all on public.pdf_books, public.pdf_chapters from anon, authenticated;
-- No client policies: everything goes through the server with the service role.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('pdf-uploads', 'pdf-uploads', false, 52428800, array['application/pdf'])
  on conflict (id) do nothing;

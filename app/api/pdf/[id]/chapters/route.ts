import { NextRequest, NextResponse } from "next/server";
import { adminSupabase, apiError, check, HttpError, requireUser } from "@/lib/supabase/server";
import { pdfChapterUrl } from "@/lib/pdf/split";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Table of contents of one of the signed-in user's PDF books. */
export async function GET(req: NextRequest, context: Context) {
  try {
    const user = await requireUser(req);
    const { id } = await context.params;
    if (!/^[\da-f-]{36}$/i.test(id)) throw new HttpError(404, "Book not found");
    const db = adminSupabase();
    const book = check(await db.from("pdf_books").select("id").eq("id", id).eq("user_id", user.id).maybeSingle());
    if (!book) throw new HttpError(404, "Book not found");
    const rows = check(await db.from("pdf_chapters").select("ordinal, label, eyebrow, part, start_page").eq("book_id", id).order("ordinal")) ?? [];
    const chapters = rows.map((r) => ({
      url: pdfChapterUrl(id, r.ordinal), label: r.label as string, eyebrow: (r.eyebrow ?? null) as string | null,
      part: (r.part ?? null) as string | null, startPage: (r.start_page ?? null) as number | null,
    }));
    return NextResponse.json({ ok: true, chapters }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return apiError(e);
  }
}

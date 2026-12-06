import { NextRequest, NextResponse } from "next/server";
import { adminSupabase, apiError, cloudConfigured, HttpError, requireUser } from "@/lib/supabase/server";
import { signCoverUrl } from "@/lib/covers/extract";
import { pdfCoverPayload } from "@/lib/pdf/cover";
import { parsePdfUrl } from "@/lib/pdf/split";
import { coverProxyPath, coverSecret, resolveCover } from "@/lib/covers/resolve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Find a cover for the book a chapter belongs to; returns a signed proxy path or null. */
export async function GET(req: NextRequest) {
  try {
    const user = cloudConfigured() ? await requireUser(req) : null;
    const url = req.nextUrl.searchParams.get("url");
    const title = req.nextUrl.searchParams.get("title")?.slice(0, 300) || null;
    if (!url) throw new HttpError(400, "Missing url");
    let target: URL;
    try { target = new URL(url); } catch { throw new HttpError(400, "Invalid url"); }
    if (!/^https?:$/.test(target.protocol)) throw new HttpError(400, "Only http(s) URLs are allowed");
    const secret = coverSecret();
    // Uploaded PDFs carry their own cover, kept in our database.
    const pdf = parsePdfUrl(target.toString());
    if (pdf) {
      let query = adminSupabase().from("pdf_books").select("cover").eq("id", pdf.bookId);
      if (user) query = query.eq("user_id", user.id);
      const { data } = await query.maybeSingle();
      const cover = data?.cover ? `/api/pdf-cover?id=${pdf.bookId}&sig=${signCoverUrl(pdfCoverPayload(pdf.bookId), secret)}` : null;
      return NextResponse.json({ ok: true, cover }, { headers: { "Cache-Control": "private, max-age=3600" } });
    }
    const src = await resolveCover(target.toString(), title);
    return NextResponse.json({ ok: true, cover: src ? coverProxyPath(src, secret) : null },
      { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    return apiError(e);
  }
}

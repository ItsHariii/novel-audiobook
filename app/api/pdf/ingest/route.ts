import { NextRequest, NextResponse } from "next/server";
import { apiError, HttpError, requireUser } from "@/lib/supabase/server";
import { ingestPdf } from "@/lib/pdf/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Step 2: extract text from the uploaded PDF and store it as chapters. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => null) as { id?: string; path?: string } | null;
    if (!body?.id || !/^[\da-f-]{36}$/i.test(body.id) || !body.path) throw new HttpError(400, "Missing upload");
    if (body.path !== `${user.id}/${body.id}.pdf`) throw new HttpError(403, "Upload not found");
    const book = await ingestPdf(user.id, body.id, body.path);
    return NextResponse.json({ ok: true, ...book }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return apiError(e);
  }
}

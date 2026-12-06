import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { adminSupabase, apiError, check, HttpError, requireUser } from "@/lib/supabase/server";
import { PDF_BUCKET } from "@/lib/pdf/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Step 1: hand the browser a signed URL so the file goes straight to storage (Vercel caps bodies at 4.5 MB). */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const id = randomUUID();
    const path = `${user.id}/${id}.pdf`;
    const signed = check(await adminSupabase().storage.from(PDF_BUCKET).createSignedUploadUrl(path)) as { token: string };
    return NextResponse.json({ ok: true, id, path, token: signed.token }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof HttpError) return apiError(e);
    return apiError(e);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { adminSupabase } from "@/lib/supabase/server";
import { verifyCoverUrl } from "@/lib/covers/extract";
import { coverSecret } from "@/lib/covers/resolve";
import { pdfCoverPayload } from "@/lib/pdf/cover";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (status: number) => new NextResponse(null, { status, headers: { "Cache-Control": "no-store" } });

/** An uploaded PDF's cover. Only reachable with the signature /api/cover hands out, so `<img>` can load it. */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  const sig = req.nextUrl.searchParams.get("sig");
  if (!id || !sig || !/^[\da-f-]{36}$/i.test(id) || !verifyCoverUrl(pdfCoverPayload(id), sig, coverSecret())) return fail(403);
  const { data } = await adminSupabase().from("pdf_books").select("cover").eq("id", id).maybeSingle();
  const match = /^data:image\/jpeg;base64,(.+)$/.exec((data?.cover as string | null) ?? "");
  if (!match) return fail(404);
  return new NextResponse(Buffer.from(match[1], "base64"), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" },
  });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { loadCalendarFile } from "@/lib/portal/calendar/load";

// One event as a .ics download for Apple Calendar, Outlook and the like.
// Read as the signed-in person, so RLS decides who can download what.
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...NO_STORE } });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return text("Not found", 404);
  const load = await loadCalendarFile(id, new Date());
  if (load.kind === "signed_out") {
    const next = encodeURIComponent(`/portal/calendar/${id}`);
    return NextResponse.redirect(new URL(`/portal/sign-in?next=${next}`, request.url), 303);
  }
  if (load.kind === "not_found" || load.kind === "forbidden") return text("Not found", 404);
  if (load.kind === "error") return text("Unavailable", 503);
  return new NextResponse(load.data.body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${load.data.filename}"`,
      ...NO_STORE,
    },
  });
}

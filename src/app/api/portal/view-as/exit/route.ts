// POST /api/portal/view-as/exit  { reason: "exit" | "switch" | "sign_out" }
//
// The one write a viewing session may make (the proxy allows exactly this path).
// Ends this session's view through portal.end_view_as, which records
// view_as.end with the reason, and answers where the browser goes next: the
// person's admin page (exit), Admin > People (switch) or sign-in (sign_out).
// Same-origin posts only. Not viewing is no error: end_view_as returns false,
// logs nothing, and the answer is the same.
import { NextResponse } from "next/server";
import { z } from "zod";
import { logPortalFailure } from "@/lib/portal/log";
import { createPortalServerClient } from "@/lib/portal/supabase/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };
const PEOPLE = "/portal/admin/people";

const bodySchema = z.strictObject({ reason: z.enum(["exit", "switch", "sign_out"]) });
type Reason = z.infer<typeof bodySchema>["reason"];

const targetSchema = z.uuid();

const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: NO_STORE });

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

function nextFor(reason: Reason, target: string | null): string {
  if (reason === "sign_out") return "/portal/sign-in";
  if (reason === "exit" && target) return `${PEOPLE}/${target}`;
  return PEOPLE;
}

type Client = Awaited<ReturnType<typeof createPortalServerClient>>;

/** Who is being viewed, read before the view ends. Null when not viewing or unreadable. */
async function currentTarget(supabase: Client): Promise<string | null> {
  try {
    const { data, error } = await supabase.schema("portal").rpc("my_view_state");
    if (error) {
      logPortalFailure("view-as exit state", error);
      return null;
    }
    const id = targetSchema.safeParse(data?.[0]?.viewing_as_id);
    return id.success ? id.data : null;
  } catch (err) {
    logPortalFailure("view-as exit state", err);
    return null;
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return json({ error: "bad_request" }, 400);
  const { reason } = parsed.data;

  try {
    const supabase = await createPortalServerClient();
    const target = await currentTarget(supabase);
    const { error } = await supabase.schema("portal").rpc("end_view_as", { p_reason: reason });
    if (error) {
      logPortalFailure("view-as exit", error);
      return json({ error: "unavailable" }, 503);
    }
    return json({ next: nextFor(reason, target) }, 200);
  } catch (err) {
    logPortalFailure("view-as exit", err);
    return json({ error: "unavailable" }, 503);
  }
}

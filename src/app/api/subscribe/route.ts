import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp } from "@/lib/announcements/rate-limit";
import { EMAIL_MAX } from "@/lib/contact/limits";
import { allowFormSubmission } from "@/lib/portal/auth/throttle";

const BEEHIIV_API_KEY = process.env.BEEHIIV_API_KEY ?? "";
const BEEHIIV_PUBLICATION_ID = process.env.BEEHIIV_PUBLICATION_ID ?? "";

const INVALID = "Valid email required";
const THROTTLE_UNAVAILABLE = "We couldn't send that right now. Please try again in a few minutes.";

const subscribeSchema = z.object({
  email: z.string(INVALID).trim().toLowerCase().max(EMAIL_MAX, INVALID).pipe(z.email(INVALID)),
});

export async function POST(request: Request) {
  try {
    let json: unknown;
    try {
      json = await request.json();
    } catch {
      return NextResponse.json({ error: INVALID }, { status: 400 });
    }
    const parsed = subscribeSchema.safeParse(json);
    if (!parsed.success) return NextResponse.json({ error: INVALID }, { status: 400 });

    // Durable per-IP limit (5 an hour). Fails closed: see allowFormSubmission.
    const throttle = await allowFormSubmission("subscribe", clientIp(request));
    if (throttle === "limited") {
      return NextResponse.json({ error: "Too many sign-ups. Please try again later." }, { status: 429 });
    }
    if (throttle !== "allowed") {
      return NextResponse.json({ error: THROTTLE_UNAVAILABLE }, { status: 503 });
    }

    const res = await fetch(
      `https://api.beehiiv.com/v2/publications/${BEEHIIV_PUBLICATION_ID}/subscriptions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${BEEHIIV_API_KEY}`,
        },
        body: JSON.stringify({
          email: parsed.data.email,
          // CASL: never silently re-add someone who unsubscribed, and make every
          // new subscriber confirm by email. double_opt_override "on" is from
          // https://developers.beehiiv.com/api-reference/subscriptions/create
          reactivate_existing: false,
          double_opt_override: "on",
          send_welcome_email: true,
        }),
      },
    );

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      console.error("Beehiiv error:", res.status, data);
      return NextResponse.json(
        { error: "Failed to subscribe. Please try again." },
        { status: 500 },
      );
    }

    return NextResponse.json({ message: "Subscribed" });
  } catch (err) {
    console.error("Subscribe API error:", err);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

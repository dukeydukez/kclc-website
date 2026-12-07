import { NextResponse } from "next/server";
import { Resend } from "resend";
import { buildConfirmationEmail, buildMediaEmail, type EmailMeta } from "@/lib/announcements/emails";
import { allowRequest, clientIp } from "@/lib/announcements/rate-limit";
import {
  addDays,
  addWeeks,
  earliestEligibleSunday,
  isEligible,
  isIsoDate,
  weeksBetween,
} from "@/lib/announcements/schedule";
import { announcementSchema, type AnnouncementInput } from "@/lib/announcements/schema";

const resend = new Resend(process.env.RESEND_API_KEY);
const RECIPIENT = process.env.ANNOUNCEMENTS_EMAIL ?? "dholness@kclcministries.org";
const FROM = "KCLC Announcements <noreply@kclc.corexcreative.com>";
const MIN_SUBMIT_TIME_MS = 2000;
const SUBMISSIONS_PER_HOUR = 10;

function schedule(input: AnnouncementInput, now: Date): EmailMeta {
  const requestedStart = input.startSunday;
  const moved = !isEligible(requestedStart, now);
  const startSunday = moved ? earliestEligibleSunday(now) : requestedStart;
  const shift = moved ? weeksBetween(requestedStart, startSunday) : 0;
  const endSunday = addWeeks(input.endSunday, shift);

  // Flag an event that happens before the first Sunday, or more than a week after the last.
  const eventDate = input.eventDate && isIsoDate(input.eventDate) ? input.eventDate : null;
  const eventOutsideRun = eventDate !== null && (eventDate < startSunday || eventDate > addDays(endSunday, 6));

  return { startSunday, endSunday, requestedStart, moved, eventOutsideRun };
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Spam: honeypot filled, or submitted impossibly fast. Pretend success.
  const probe = raw as { website?: unknown; ts?: unknown };
  if (probe?.website || (typeof probe?.ts === "number" && probe.ts > 0 && Date.now() - probe.ts < MIN_SUBMIT_TIME_MS)) {
    return NextResponse.json({ success: true });
  }

  if (!allowRequest(`submit:${clientIp(request)}`, SUBMISSIONS_PER_HOUR)) {
    return NextResponse.json({ error: "Too many submissions. Please try again later." }, { status: 429 });
  }

  const parsed = announcementSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] ??= issue.message;
    }
    return NextResponse.json(
      { error: "Please check the highlighted fields.", fieldErrors },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const meta = schedule(input, new Date());

  try {
    const media = buildMediaEmail(input, meta);
    const { error } = await resend.emails.send({
      from: FROM,
      to: [RECIPIENT],
      replyTo: input.email,
      subject: media.subject,
      html: media.html,
    });
    if (error) {
      console.error("Announcement email failed:", error);
      return NextResponse.json(
        { error: "We couldn't send your request. Please try again in a minute." },
        { status: 500 },
      );
    }

    const confirmation = buildConfirmationEmail(input, meta);
    const { error: confirmError } = await resend.emails.send({
      from: FROM,
      to: [input.email],
      replyTo: RECIPIENT,
      subject: confirmation.subject,
      html: confirmation.html,
    });
    if (confirmError) console.error("Announcement confirmation failed:", confirmError);

    return NextResponse.json({
      success: true,
      startSunday: meta.startSunday,
      endSunday: meta.endSunday,
      moved: meta.moved,
    });
  } catch (err) {
    console.error("Announcement API error:", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

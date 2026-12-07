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
import { announcementSchema, blobStoreHost, type AnnouncementInput } from "@/lib/announcements/schema";

// Created on first use so builds without RESEND_API_KEY (e.g. previews) don't fail.
let resendClient: Resend | null = null;
const getResend = () => (resendClient ??= new Resend(process.env.RESEND_API_KEY));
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

  const parsed = announcementSchema.safeParse(raw);
  // Spam: honeypot filled, or submitted impossibly fast. elapsedMs is measured
  // in the browser, so a skewed device clock can't make a person look like a bot.
  const probe = raw as { website?: unknown; elapsedMs?: unknown };
  const tooFast = typeof probe?.elapsedMs === "number" && probe.elapsedMs >= 0 && probe.elapsedMs < MIN_SUBMIT_TIME_MS;
  if (probe?.website || tooFast) {
    const start = earliestEligibleSunday(new Date());
    return NextResponse.json({ success: true, startSunday: start, endSunday: start, moved: false });
  }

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

  const ownHost = blobStoreHost(process.env.BLOB_READ_WRITE_TOKEN);
  if (ownHost) {
    const { designFiles, referenceFiles, audioFile } = parsed.data;
    const all = [...designFiles, ...referenceFiles, ...(audioFile ? [audioFile] : [])];
    if (all.some((f) => new URL(f.url).hostname !== ownHost)) {
      return NextResponse.json({ error: "One of the files didn't come from this form. Please upload it again." }, { status: 400 });
    }
  }

  // Counted only for valid requests, per person, so a church Wi-Fi isn't one bucket.
  if (!allowRequest(`submit:${clientIp(request)}:${parsed.data.email.toLowerCase()}`, SUBMISSIONS_PER_HOUR)) {
    return NextResponse.json({ error: "Too many submissions. Please try again later." }, { status: 429 });
  }

  const input = parsed.data;
  const meta = schedule(input, new Date());

  try {
    const media = buildMediaEmail(input, meta);
    const { error } = await getResend().emails.send({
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
    const { error: confirmError } = await getResend().emails.send({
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

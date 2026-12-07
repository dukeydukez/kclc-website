import { NextResponse } from "next/server";
import { allowRequest, clientIp } from "@/lib/announcements/rate-limit";
import { verifyTurnstile } from "@/lib/announcements/turnstile";
import { issueUploadPass } from "@/lib/announcements/upload-pass";
import { TURNSTILE_ACTION } from "@/lib/announcements/upload-pass-shared";

const CHECKS_PER_HOUR = 20;

/** Swaps one Turnstile token for an upload pass that covers every file on the form. */
export async function POST(request: Request) {
  let token: unknown;
  try {
    token = ((await request.json()) as { token?: unknown }).token;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const ip = clientIp(request);
  if (!allowRequest(`verify:${ip}`, CHECKS_PER_HOUR)) {
    return NextResponse.json({ error: "Too many tries from this connection. Please try again in an hour." }, { status: 429 });
  }

  const result = await verifyTurnstile(token, ip, TURNSTILE_ACTION);
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (result === "skipped" || !secret) return NextResponse.json({ required: false });
  if (result === "fail") {
    return NextResponse.json({ error: "The security check didn’t pass. Please try again." }, { status: 403 });
  }
  if (result === "unavailable") console.error("turnstile: Cloudflare unavailable, upload pass issued without a check");
  return NextResponse.json({ required: true, pass: issueUploadPass(secret) });
}

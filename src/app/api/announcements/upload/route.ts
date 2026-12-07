import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES, UPLOAD_PREFIX } from "@/lib/announcements/schema";
import { allowRequest, clientIp } from "@/lib/announcements/rate-limit";

const TOKENS_PER_HOUR = 30;
const TOKEN_LIFETIME_MS = 10 * 60 * 1000;
const DELETE_AFTER_DAYS = 120;

export async function POST(request: Request) {
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }

  if (body.type === "blob.generate-client-token" && !allowRequest(clientIp(request), TOKENS_PER_HOUR)) {
    return NextResponse.json(
      { error: "Too many uploads from this connection. Please try again in an hour." },
      { status: 429 },
    );
  }

  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith(UPLOAD_PREFIX) || pathname.includes("..")) {
          throw new Error("Invalid upload path.");
        }
        return {
          allowedContentTypes: [...ALLOWED_UPLOAD_TYPES],
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
          validUntil: Date.now() + TOKEN_LIFETIME_MS,
          ttlDays: DELETE_AFTER_DAYS,
        };
      },
    });
    return NextResponse.json(json);
  } catch (error) {
    console.error("Announcement upload token error:", error);
    return NextResponse.json({ error: "Upload could not start. Please try again." }, { status: 400 });
  }
}

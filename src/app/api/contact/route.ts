import { NextResponse } from "next/server";
import { Resend } from "resend";
import { escapeHtml } from "@/lib/announcements/emails";
import { clientIp } from "@/lib/announcements/rate-limit";
import { allowFormSubmission } from "@/lib/portal/auth/throttle";
import { contactSchema, servicesFieldSchema, type ContactInput } from "@/lib/contact/schema";

// Created on first use so builds without RESEND_API_KEY (e.g. previews) don't fail.
let resendClient: Resend | null = null;
const getResend = () => (resendClient ??= new Resend(process.env.RESEND_API_KEY));
const CONTACT_EMAIL = process.env.CONTACT_EMAIL ?? "kingswaycommunitylifecentre@gmail.com";
// Service/application requests (e.g. wedding) always go to the church admin inbox.
const SERVICE_REQUEST_EMAIL = process.env.SERVICE_REQUEST_EMAIL ?? "admin@kclcministries.org";
const BEEHIIV_API_KEY = process.env.BEEHIIV_API_KEY ?? "";
const BEEHIIV_PUBLICATION_ID = process.env.BEEHIIV_PUBLICATION_ID ?? "";

interface Attachment {
  /** Generated, safe name the file is forwarded under, e.g. "attachment.pdf". */
  filename: string;
  /** The visitor's own file name, cleaned, for the email body only. */
  originalName: string;
  content: Buffer;
}

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4MB (Vercel serverless body limit)
const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// Each allowed extension, the MIME types a browser may send for it, and the
// file's first bytes. Legacy .doc is not accepted (macro risk); KCLC's own
// wedding form is a PDF (public/forms/wedding-application-form.pdf).
const ALLOWED_UPLOADS: Record<string, { types: readonly string[]; magic: readonly number[] }> = {
  pdf: { types: ["application/pdf"], magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  docx: { types: [DOCX_TYPE], magic: [0x50, 0x4b, 0x03, 0x04] }, // PK zip
  jpg: { types: ["image/jpeg"], magic: [0xff, 0xd8, 0xff] },
  jpeg: { types: ["image/jpeg"], magic: [0xff, 0xd8, 0xff] },
  png: { types: ["image/png"], magic: [0x89, 0x50, 0x4e, 0x47] },
};
const UNSUPPORTED_FILE = "Unsupported file type. Please upload a PDF, a Word document (.docx), or a JPG or PNG image.";
const ORIGINAL_NAME_MAX = 100;
const UNTYPED = new Set(["", "application/octet-stream"]);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/**
 * The extension must be on the list and the file must start with that
 * format's bytes. The MIME type must fit the extension, or be missing: a file
 * with no type (common on Windows) arrives as "" or, through a browser's
 * multipart encoding, "application/octet-stream". Any other type is refused.
 * Returns the extension, or null.
 */
function allowedUploadExtension(file: File, bytes: Buffer): string | null {
  const extension = extensionOf(file.name);
  const rule = Object.hasOwn(ALLOWED_UPLOADS, extension) ? ALLOWED_UPLOADS[extension] : undefined;
  if (!rule) return null;
  if (!UNTYPED.has(file.type) && !rule.types.includes(file.type)) return null;
  if (bytes.length < rule.magic.length || !rule.magic.every((b, i) => bytes[i] === b)) return null;
  return extension;
}

/** The visitor's file name for the email body: no control or bidi/format characters (e.g. RTLO), at most 100 characters. */
function cleanOriginalName(name: string): string {
  const cleaned = Array.from(name.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "").trim());
  return cleaned.slice(0, ORIGINAL_NAME_MAX).join("") || "(no name)";
}

// Service labels that require a completed application form before the request can be submitted.
const SERVICES_REQUIRING_FORM = new Set(["Wedding Ceremony"]);

const MIN_SUBMIT_TIME_MS = 2000;

const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 });

/** A text field of the multipart form; a file or a missing field reads as undefined. */
function textField(form: FormData, key: string): string | undefined {
  const value = form.get(key);
  return typeof value === "string" ? value : undefined;
}

/** Spam checks run on the raw input, before validation, so a bot always gets a quiet success. */
function looksLikeSpam(raw: { website?: unknown; _ts?: unknown }): boolean {
  if (raw.website) return true;
  const ts = Number(raw._ts);
  return Boolean(raw._ts) && Number.isFinite(ts) && Date.now() - ts < MIN_SUBMIT_TIME_MS;
}

export async function POST(request: Request) {
  try {
    let raw: Record<string, unknown>;
    let attachment: Attachment | undefined;

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      // Service request with an optional completed form attached.
      const form = await request.formData();
      const probe = { website: textField(form, "website"), _ts: textField(form, "_ts") };
      if (looksLikeSpam(probe)) return NextResponse.json({ success: true });

      const services = servicesFieldSchema.safeParse(textField(form, "services") ?? "");
      if (!services.success) return badRequest(services.error.issues[0]?.message ?? "Invalid request.");
      raw = {
        name: textField(form, "name") ?? "",
        email: textField(form, "email") ?? "",
        services: services.data,
        details: textField(form, "details") ?? "",
        formType: "service-request",
        newsletter: textField(form, "newsletter"),
      };

      const upload = form.get("attachment");
      if (upload instanceof File && upload.size > 0) {
        if (upload.size > MAX_UPLOAD_BYTES) {
          return badRequest("The uploaded file is too large. Please keep it under 4MB.");
        }
        const content = Buffer.from(await upload.arrayBuffer());
        const extension = allowedUploadExtension(upload, content);
        if (!extension) return badRequest(UNSUPPORTED_FILE);
        attachment = {
          filename: `attachment.${extension}`,
          originalName: cleanOriginalName(upload.name),
          content,
        };
      }
    } else {
      let json: unknown;
      try {
        json = await request.json();
      } catch {
        return badRequest("Invalid request.");
      }
      if (typeof json !== "object" || json === null || Array.isArray(json)) return badRequest("Invalid request.");
      raw = json as Record<string, unknown>;
      // Spam protection: honeypot filled (bots auto-fill hidden fields) or submitted
      // in under 2 seconds. Return success to avoid tipping off the bot.
      if (looksLikeSpam(raw)) return NextResponse.json({ success: true });
    }

    const parsed = contactSchema.safeParse(raw);
    if (!parsed.success) return badRequest(parsed.error.issues[0]?.message ?? "Invalid request.");
    const body: ContactInput = parsed.data;

    const requiresForm = body.services?.some((s) => SERVICES_REQUIRING_FORM.has(s));
    if (requiresForm && !attachment) {
      return NextResponse.json(
        { error: "Please attach your completed application form to submit this request." },
        { status: 400 },
      );
    }

    // Durable per-IP limit, after the spam checks (bots get their quiet 200 with
    // no database call) and validation (a typo doesn't use up an attempt).
    // Fails closed: see allowFormSubmission.
    const throttle = await allowFormSubmission("contact", clientIp(request));
    if (throttle === "limited") {
      return NextResponse.json(
        { error: "You've sent several messages in the last hour. Please try again later." },
        { status: 429 },
      );
    }
    if (throttle !== "allowed") {
      return NextResponse.json(
        { error: "We couldn't send that right now. Please try again in a few minutes." },
        { status: 503 },
      );
    }

    const isServiceRequest = body.formType === "service-request";
    // Consent record for the newsletter (CASL): staff see who opted in and when.
    const consentAt = body.newsletter ? new Date().toISOString() : undefined;
    const consentLine = consentAt
      ? `<p><strong>Newsletter:</strong> opted in to the KCLC newsletter on this form at ${consentAt} (UTC).</p>`
      : "";

    const subject = isServiceRequest
      ? `Service Request from ${body.name}`
      : `New Message from ${body.name}`;

    // Everything a visitor typed is escaped, so it reaches the inbox as text, never as markup.
    const name = escapeHtml(body.name);
    const email = escapeHtml(body.email);
    const multiline = (value: string | undefined) => escapeHtml(value ?? "").replace(/\n/g, "<br>");

    const htmlBody = isServiceRequest
      ? `
        <h2>Service Request</h2>
        <p><strong>Name:</strong> ${name}</p>
        <p><strong>Email:</strong> ${email}</p>
        <p><strong>Services Requested:</strong></p>
        <ul>${body.services?.map((s) => `<li>${escapeHtml(s)}</li>`).join("") ?? ""}</ul>
        ${body.details ? `<p><strong>Additional Details:</strong></p><p>${multiline(body.details)}</p>` : ""}
        ${attachment ? `<p><strong>Attached form:</strong> ${escapeHtml(attachment.originalName)} (sent as ${attachment.filename})</p>` : ""}
        ${consentLine}
      `
      : `
        <h2>New Message</h2>
        <p><strong>Name:</strong> ${name}</p>
        <p><strong>Email:</strong> ${email}</p>
        <p><strong>Message:</strong></p>
        <p>${multiline(body.message)}</p>
        ${consentLine}
      `;

    const { error } = await getResend().emails.send({
      from: "KCLC Website <noreply@kclc.corexcreative.com>",
      to: [isServiceRequest ? SERVICE_REQUEST_EMAIL : CONTACT_EMAIL],
      replyTo: body.email,
      subject,
      html: htmlBody,
      attachments: attachment
        ? [{ filename: attachment.filename, content: attachment.content }]
        : undefined,
    });

    if (error) {
      console.error("Resend error:", error);
      return NextResponse.json(
        { error: "Failed to send message. Please try again." },
        { status: 500 },
      );
    }

    // Only visitors who ticked the newsletter box are added (fire-and-forget,
    // don't block the response).
    if (body.newsletter) {
      fetch(
        `https://api.beehiiv.com/v2/publications/${BEEHIIV_PUBLICATION_ID}/subscriptions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${BEEHIIV_API_KEY}`,
          },
          body: JSON.stringify({
            email: body.email.toLowerCase().trim(),
            // CASL: never silently re-add someone who unsubscribed, and make every
            // new subscriber confirm by email. double_opt_override "on" is from
            // https://developers.beehiiv.com/api-reference/subscriptions/create
            reactivate_existing: false,
            double_opt_override: "on",
            send_welcome_email: false,
          }),
        },
      ).catch((err) => console.error("Beehiiv subscribe error:", err));
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Contact API error:", err);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }
}

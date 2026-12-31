"use client";

import { useState, useRef, useEffect, type FormEvent } from "react";
import { SERVICES as services } from "@/lib/contact/services";
import { EMAIL_MAX, NAME_MAX, TEXT_MAX } from "@/lib/contact/limits";
import { NEWSLETTER_CONSENT_NOTICE } from "@/lib/contact/casl";

// Services with an application form. Two kinds:
//  - "download": a PDF the person fills out and uploads back (upload required to submit)
//  - "external": an online fillable form they complete on another platform (opens in a new tab)
// Add new services here \u2014 the matching block appears automatically.
type ServiceForm =
  | { kind: "download"; url: string; label: string }
  | { kind: "external"; url: string; label: string };

const SERVICE_FORMS: Record<string, ServiceForm> = {
  wedding: {
    kind: "download",
    url: "/forms/wedding-application-form.pdf",
    label: "Wedding Application Form",
  },
  dedication: {
    kind: "external",
    url: "https://docs.google.com/forms/d/e/1FAIpQLSdv8zTMavOTLcdDsxWEQYX915FVaccXbGasb6u1p8-oQitySw/viewform",
    label: "Child Dedication Form",
  },
  baptism: {
    kind: "external",
    url: "https://form.jotform.com/261357535859066",
    label: "Baptism Form",
  },
};

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4MB (Vercel serverless body limit)
// Legacy .doc isn't accepted (macro risk). The server also checks each file's first bytes.
const ALLOWED_UPLOAD_EXTENSIONS = ["pdf", "docx", "jpg", "jpeg", "png"];
const ALLOWED_UPLOAD_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
];

/** Allowed extension, and a listed MIME type or none (Windows often leaves it empty). */
function isAllowedPick(file: File): boolean {
  const dot = file.name.lastIndexOf(".");
  const extension = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
  return ALLOWED_UPLOAD_EXTENSIONS.includes(extension) && (file.type === "" || ALLOWED_UPLOAD_TYPES.includes(file.type));
}

export default function ServiceRequestForm() {
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState("");
  const [submitted, setSubmitted] = useState(false);
  // When the form is replaced by the confirmation, the focused button disappears:
  // move focus to the confirmation heading so keyboard and screen-reader users hear it.
  const confirmationRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (submitted) confirmationRef.current?.focus();
  }, [submitted]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  // Bumped on every attempt and used as the alert's key, so a repeated, identical
  // error mounts a fresh alert and screen readers announce it again.
  const [errorAttempt, setErrorAttempt] = useState(0);
  const [fileAttempt, setFileAttempt] = useState(0);
  const [honeypot, setHoneypot] = useState("");
  const [newsletter, setNewsletter] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  // Set after mount: the spam check compares it with the submit time.
  const formLoadedAt = useRef(0);

  // Deep link: /connect?service=space-rental#services arrives with that service ticked.
  useEffect(() => {
    formLoadedAt.current = Date.now();
    const requested = new URLSearchParams(window.location.search).get("service");
    if (requested && services.some((s) => s.id === requested)) {
      // The query string only exists in the browser, so it's read once after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelected((prev) => (prev.includes(requested) ? prev : [...prev, requested]));
    }
  }, []);

  // Selected services that have a form, split by kind.
  const formsForSelected = selected
    .map((id) => ({ id, form: SERVICE_FORMS[id] }))
    .filter((s): s is { id: string; form: ServiceForm } => Boolean(s.form));
  const downloadForms = formsForSelected.filter((s) => s.form.kind === "download");
  const externalForms = formsForSelected.filter((s) => s.form.kind === "external");
  // When every selected service is an online form, the person just clicks through —
  // no need for our name/email/submit, since that form collects their details.
  const onlyExternal =
    selected.length > 0 && selected.every((id) => SERVICE_FORMS[id]?.kind === "external");

  function handleFileChange(e: FormEvent<HTMLInputElement>) {
    const picked = e.currentTarget.files?.[0] ?? null;
    setFileError("");
    setFileAttempt((n) => n + 1);
    if (!picked) {
      setFile(null);
      return;
    }
    if (picked.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setFileError("That file is over 4MB. Please upload a smaller file (PDF works best).");
      return;
    }
    if (!isAllowedPick(picked)) {
      setFile(null);
      setFileError("Please upload a PDF, a Word document (.docx), or a JPG or PNG image.");
      return;
    }
    setFile(picked);
  }

  function toggle(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setErrorAttempt((n) => n + 1);

    if (downloadForms.length > 0 && !file) {
      setError("Please upload your completed application form before submitting.");
      return;
    }

    setSending(true);

    const serviceLabels = selected.map(
      (id) => services.find((s) => s.id === id)?.label ?? id,
    );

    try {
      // Sent as multipart/form-data so an optional completed form can ride along
      // as a file. The API branches on content-type and stays JSON-compatible for
      // the plain "Send Us a Message" form.
      const payload = new FormData();
      payload.append("name", name);
      payload.append("email", email);
      payload.append("services", JSON.stringify(serviceLabels));
      payload.append("details", details);
      payload.append("formType", "service-request");
      payload.append("newsletter", String(newsletter));
      payload.append("website", honeypot);
      payload.append("_ts", String(formLoadedAt.current));
      if (file) {
        payload.append("attachment", file, file.name);
      }

      const res = await fetch("/api/contact", {
        method: "POST",
        body: payload,
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to send request.");
      }

      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSending(false);
    }
  }

  if (submitted) {
    return (
      <div className="mt-10 rounded-xl border border-gold/30 bg-gold/5 p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gold/10">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="h-7 w-7 text-gold">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>
        <h3 ref={confirmationRef} tabIndex={-1} className="mt-4 font-display text-xl font-bold text-navy focus:outline-none">
          Request Received
        </h3>
        <p className="mt-2 text-sm text-subtext">
          Thank you, {name}. Someone from our team will reach out to you soon.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-10">
      <div role="group" aria-label="Choose the services you need" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {services.map((service) => (
          <button
            key={service.id}
            type="button"
            aria-pressed={selected.includes(service.id)}
            onClick={() => toggle(service.id)}
            className={`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy flex items-start gap-3 rounded-xl border p-4 text-left transition-[background-color,border-color,box-shadow] ${
              selected.includes(service.id)
                ? "border-gold bg-gold/5 shadow-sm"
                : "border-silver/40 bg-white hover:border-gold/50"
            }`}
          >
            <div
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${
                selected.includes(service.id)
                  ? "border-gold bg-gold text-white"
                  : "border-silver/60"
              }`}
            >
              {selected.includes(service.id) && (
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
              )}
            </div>
            <div>
              <p className="text-sm font-semibold text-navy">{service.label}</p>
              <p className="mt-0.5 text-xs text-subtext">{service.description}</p>
            </div>
          </button>
        ))}
      </div>

      {selected.length > 0 && (
        <div className="mt-8 space-y-4">
          {externalForms.length > 0 && (
            <div className="rounded-xl border border-gold/30 bg-gold/5 p-5">
              <p className="text-sm font-semibold text-navy">
                Complete your {externalForms.length > 1 ? "forms" : "form"} online
              </p>
              <p className="mt-1 text-xs text-subtext">
                Click the {externalForms.length > 1 ? "buttons" : "button"} below to fill out and
                submit your {externalForms.length > 1 ? "forms" : "form"} online.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {externalForms.map(({ id, form }) => (
                  <a
                    key={id}
                    href={form.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy inline-flex items-center gap-2 rounded-lg border border-gold/40 bg-white px-4 py-2.5 text-sm font-semibold text-navy transition-colors hover:border-gold hover:bg-gold/5"
                  >
                    <svg className="h-4 w-4 text-gold" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                    </svg>
                    Open {form.label}
                  </a>
                ))}
              </div>
            </div>
          )}

          {!onlyExternal && (
          <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="service-name" className="block text-sm font-medium text-navy">
                Name
              </label>
              <input
                id="service-name"
                maxLength={NAME_MAX}
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-silver/60 bg-white px-4 py-3 text-sm text-darktext outline-none transition-colors focus:border-gold focus:ring-2 focus:ring-gold/20"
                placeholder="Your name"
              />
            </div>
            <div>
              <label htmlFor="service-email" className="block text-sm font-medium text-navy">
                Email
              </label>
              <input
                id="service-email"
                maxLength={EMAIL_MAX}
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-silver/60 bg-white px-4 py-3 text-sm text-darktext outline-none transition-colors focus:border-gold focus:ring-2 focus:ring-gold/20"
                placeholder="your@email.com"
              />
            </div>
          </div>
          <div>
            <label htmlFor="service-details" className="block text-sm font-medium text-navy">
              Additional Details <span className="text-subtext font-normal">(optional)</span>
            </label>
            <textarea
              id="service-details"
              maxLength={TEXT_MAX}
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="mt-1.5 w-full resize-none rounded-lg border border-silver/60 bg-white px-4 py-3 text-sm text-darktext outline-none transition-colors focus:border-gold focus:ring-2 focus:ring-gold/20"
              placeholder={
                selected.includes("space-rental")
                  ? "Event type, preferred date and time, and expected guest count"
                  : "Anything else you'd like us to know?"
              }
            />
          </div>
          {downloadForms.length > 0 && (
            <div className="rounded-xl border border-gold/30 bg-gold/5 p-5">
              <p className="text-sm font-semibold text-navy">
                Application {downloadForms.length > 1 ? "forms" : "form"}
              </p>
              <p className="mt-1 text-xs text-subtext">
                Download the {downloadForms.length > 1 ? "forms" : "form"} below, fill it
                out, and upload it here so our team has everything they need to help you.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {downloadForms.map(({ id, form }) => (
                  <a
                    key={id}
                    href={form.url}
                    download
                    className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy inline-flex items-center gap-2 rounded-lg border border-gold/40 bg-white px-4 py-2.5 text-sm font-semibold text-navy transition-colors hover:border-gold hover:bg-gold/5"
                  >
                    <svg className="h-4 w-4 text-gold" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                    </svg>
                    Download {form.label}
                  </a>
                ))}
              </div>

              <div className="mt-5">
                <label htmlFor="service-upload" className="block text-sm font-medium text-navy">
                  Upload completed form <span className="font-normal text-gold">(required)</span>
                </label>
                <input
                  id="service-upload"
                  type="file"
                  accept={ALLOWED_UPLOAD_EXTENSIONS.map((ext) => `.${ext}`).join(",")}
                  onChange={handleFileChange}
                  className="mt-1.5 block w-full text-sm text-subtext file:mr-4 file:cursor-pointer file:rounded-lg file:border-0 file:bg-gold file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-navy hover:file:bg-gold-dark"
                />
                {file && !fileError && (
                  <p className="mt-2 text-xs text-navy">
                    Attached: <span className="font-medium">{file.name}</span>
                  </p>
                )}
                {fileError && <p key={fileAttempt} role="alert" className="mt-2 text-xs text-red-600">{fileError}</p>}
                <p className="mt-2 text-xs text-subtext">
                  PDF, Word (.docx), JPG or PNG, up to 4MB. Download the form above, fill it out, and upload it to submit your request.
                </p>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center gap-3">
              <input
                id="service-newsletter"
                type="checkbox"
                checked={newsletter}
                onChange={(e) => setNewsletter(e.target.checked)}
                aria-describedby="service-newsletter-notice"
                className="h-4 w-4 shrink-0 rounded border-silver/60 accent-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
              />
              <label htmlFor="service-newsletter" className="text-sm text-navy">
                Send me the KCLC newsletter
              </label>
            </div>
            <p id="service-newsletter-notice" className="mt-1.5 pl-7 text-xs leading-relaxed text-subtext">
              {NEWSLETTER_CONSENT_NOTICE}
            </p>
          </div>

          {/* Honeypot - hidden from real users, bots auto-fill it */}
          <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", top: "-9999px" }}>
            <label htmlFor="service-website">Website</label>
            <input
              id="service-website"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>
          {error && (
            <p key={errorAttempt} role="alert" className="text-sm text-red-600">{error}</p>
          )}
          <button
            type="submit"
            disabled={sending}
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy rounded-lg bg-gold px-8 py-3.5 text-sm font-semibold text-navy transition-[background-color,box-shadow] hover:bg-gold-dark hover:shadow-lg disabled:opacity-50"
          >
            {sending ? "Sending..." : "Submit Request"}
          </button>
          </>
          )}
        </div>
      )}
    </form>
  );
}

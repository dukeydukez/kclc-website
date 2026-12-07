"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  MAX_RUN_SUNDAYS,
  addDays,
  addWeeks,
  eligibleSundays,
  formatSunday,
  type IsoDate,
} from "@/lib/announcements/schedule";
import { SCRIPT_MAX_WORDS, wordCount, type Placement } from "@/lib/announcements/schema";
import FileUploadField, { type UploadState } from "./FileUploadField";
import ScriptField from "./ScriptField";
import {
  AUDIO_ACCEPT,
  AUDIO_OPTIONS,
  AUDIO_TYPES,
  DESIGN_ACCEPT,
  DESIGN_OPTIONS,
  DESIGN_TYPES,
  IMAGE_ACCEPT,
  IMAGE_TYPES,
  MINISTRY_SUGGESTIONS,
  PLACEMENT_OPTIONS,
  type AudioChoice,
  type DesignChoice,
} from "./options";
import { ChoiceCards, Field, Section, inputClass } from "./ui";

const FIELD_LABELS: Record<string, string> = {
  name: "Your name",
  ministry: "Ministry or department",
  email: "Email",
  phone: "Phone",
  title: "Title",
  description: "What’s happening",
  eventDate: "Event date",
  eventTime: "Time",
  location: "Location",
  nextStep: "The one next step",
  link: "Link",
  startSunday: "First Sunday",
  endSunday: "Last Sunday",
  placements: "Where it should appear",
  designChoice: "Design",
  designFiles: "Your design files",
  designBrief: "Design brief",
  referenceFiles: "Reference images",
  audioChoice: "Voiceover",
  script: "Your script",
  audioFile: "Your recording",
  notes: "Notes",
};

const EMPTY_UPLOAD: UploadState = { files: [], busy: false, failed: false };

const INITIAL = {
  name: "",
  email: "",
  phone: "",
  ministry: "",
  title: "",
  description: "",
  eventDate: "",
  eventTime: "",
  location: "",
  nextStep: "",
  link: "",
  startSunday: "",
  endSunday: "",
  designBrief: "",
  script: "",
  notes: "",
  website: "",
};
type TextKey = keyof typeof INITIAL;

interface Result {
  startSunday: IsoDate;
  endSunday: IsoDate;
  moved: boolean;
}

export default function AnnouncementRequestForm() {
  const [values, setValues] = useState(INITIAL);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [designChoice, setDesignChoice] = useState<DesignChoice | null>(null);
  const [audioChoice, setAudioChoice] = useState<AudioChoice | null>(null);
  const [designUpload, setDesignUpload] = useState(EMPTY_UPLOAD);
  const [referenceUpload, setReferenceUpload] = useState(EMPTY_UPLOAD);
  const [audioUpload, setAudioUpload] = useState(EMPTY_UPLOAD);
  const [sundays, setSundays] = useState<IsoDate[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [focusFirstError, setFocusFirstError] = useState(0);
  const loadedAt = useRef(0);
  const topRef = useRef<HTMLDivElement>(null);

  // Dates depend on "now", so compute them in the browser after mount.
  useEffect(() => {
    loadedAt.current = performance.now();
    const list = eligibleSundays(new Date());
    setSundays(list);
    setValues((v) => ({ ...v, startSunday: list[0], endSunday: list[0] }));
  }, []);

  // After a failed submit, move focus to the error summary so screen readers announce it.
  useEffect(() => {
    if (focusFirstError) document.getElementById("form-errors")?.focus();
  }, [focusFirstError]);

  useEffect(() => {
    if (result) topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  const set = (key: TextKey, value: string) => setValues((v) => ({ ...v, [key]: value }));

  const setStart = (start: IsoDate) =>
    setValues((v) => ({
      ...v,
      startSunday: start,
      endSunday: v.endSunday < start || v.endSunday > addWeeks(start, MAX_RUN_SUNDAYS - 1) ? start : v.endSunday,
    }));

  const togglePlacement = (p: Placement) =>
    setPlacements((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const endOptions = values.startSunday
    ? Array.from({ length: MAX_RUN_SUNDAYS }, (_, i) => addWeeks(values.startSunday, i))
    : [];
  const runCount = endOptions.indexOf(values.endSunday) + 1;

  const eventOutsideRun =
    !!values.eventDate &&
    !!values.startSunday &&
    (values.eventDate < values.startSunday || values.eventDate > addDays(values.endSunday, 6));

  const activeUploads = [
    designChoice === "have" ? designUpload : EMPTY_UPLOAD,
    designChoice === "need" ? referenceUpload : EMPTY_UPLOAD,
    audioChoice === "recorded" ? audioUpload : EMPTY_UPLOAD,
  ];
  const uploading = activeUploads.some((u) => u.busy);
  const uploadFailed = activeUploads.some((u) => u.failed);
  const scriptTooLong = audioChoice === "script" && wordCount(values.script) > SCRIPT_MAX_WORDS;

  function clientErrors(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!designChoice) e.designChoice = "Choose one design option.";
    if (!audioChoice) e.audioChoice = "Choose one voiceover option.";
    if (!placements.length) e.placements = "Choose at least one place for it to appear.";
    return e;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(undefined);
    const local = clientErrors();
    if (Object.keys(local).length) {
      setErrors(local);
      setFormError(undefined);
      setFocusFirstError((n) => n + 1);
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          elapsedMs: Math.round(performance.now() - loadedAt.current),
          placements,
          designChoice,
          audioChoice,
          designFiles: designChoice === "have" ? designUpload.files : [],
          referenceFiles: designChoice === "need" ? referenceUpload.files : [],
          audioFile: audioChoice === "recorded" ? audioUpload.files[0] : undefined,
          script: audioChoice === "script" ? values.script : "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const fieldErrors = data.fieldErrors ?? {};
        setErrors(fieldErrors);
        setFormError(Object.keys(fieldErrors).length ? undefined : data.error ?? "Something went wrong. Please try again.");
        setFocusFirstError((n) => n + 1);
        return;
      }
      setErrors({});
      const start = typeof data.startSunday === "string" ? data.startSunday : values.startSunday;
      const end = typeof data.endSunday === "string" ? data.endSunday : values.endSunday;
      setResult({ startSunday: start, endSunday: end, moved: Boolean(data.moved) });
    } catch {
      setFormError("We couldn’t reach the server. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  function reset() {
    setValues({ ...INITIAL, startSunday: sundays[0] ?? "", endSunday: sundays[0] ?? "" });
    setPlacements([]);
    setDesignChoice(null);
    setAudioChoice(null);
    setErrors({});
    setResult(null);
    loadedAt.current = performance.now();
  }

  if (result) {
    return (
      <div ref={topRef} className="scroll-mt-28 rounded-2xl border border-gold/40 bg-gold/5 p-8 text-center sm:p-12">
        <p className="text-xs font-semibold uppercase tracking-widest text-burgundy">Received</p>
        <h2 className="mt-3 text-balance font-display text-2xl font-bold text-navy sm:text-3xl">Your announcement is in.</h2>
        <p className="mx-auto mt-4 max-w-md text-subtext">
          It’s set to start <strong className="text-navy">{formatSunday(result.startSunday)}</strong>
          {result.endSunday !== result.startSunday && (
            <> and run until <strong className="text-navy">{formatSunday(result.endSunday)}</strong></>
          )}
          . We sent a copy to your email. Reply to it if anything changes.
        </p>
        {result.moved && (
          <p className="mx-auto mt-4 max-w-md text-sm text-burgundy">
            The Tuesday cutoff passed while you were filling this in, so it starts a week later than you picked.
          </p>
        )}
        <button type="button" onClick={reset} className="mt-8 rounded-lg bg-navy px-6 py-3 text-sm font-semibold text-white hover:bg-navy-light">
          Submit another announcement
        </button>
      </div>
    );
  }

  return (
    <form id="form" onSubmit={handleSubmit} noValidate className="scroll-mt-32 space-y-6">
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={values.website} onChange={(e) => set("website", e.target.value)} className="hidden" />

      <Section step={1} title="About you">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="name" label="Your name" error={errors.name}>
            <input id="name" required autoComplete="name" value={values.name} onChange={(e) => set("name", e.target.value)} className={inputClass} />
          </Field>
          <Field id="ministry" label="Ministry or department" error={errors.ministry}>
            <input id="ministry" required list="ministries" value={values.ministry} onChange={(e) => set("ministry", e.target.value)} className={inputClass} />
            <datalist id="ministries">{MINISTRY_SUGGESTIONS.map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <Field id="email" label="Email" error={errors.email}>
            <input id="email" type="email" required autoComplete="email" value={values.email} onChange={(e) => set("email", e.target.value)} className={inputClass} />
          </Field>
          <Field id="phone" label="Phone" optional error={errors.phone}>
            <input id="phone" type="tel" autoComplete="tel" value={values.phone} onChange={(e) => set("phone", e.target.value)} className={inputClass} />
          </Field>
        </div>
      </Section>

      <Section step={2} title="The announcement">
        <Field id="title" label="Title" error={errors.title}>
          <input id="title" required placeholder="e.g. Youth Winter Retreat" value={values.title} onChange={(e) => set("title", e.target.value)} className={inputClass} />
        </Field>
        <Field id="description" label="What’s happening?" error={errors.description} help="Who it’s for and why it matters. A sentence or two is enough.">
          <textarea id="description" rows={4} value={values.description} onChange={(e) => set("description", e.target.value)} className={`${inputClass} resize-y`} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field id="eventDate" label="Event date" optional error={errors.eventDate}>
            <input id="eventDate" type="date" value={values.eventDate} onChange={(e) => set("eventDate", e.target.value)} className={inputClass} />
          </Field>
          <Field id="eventTime" label="Time" optional error={errors.eventTime}>
            <input id="eventTime" placeholder="e.g. 7:00 PM" value={values.eventTime} onChange={(e) => set("eventTime", e.target.value)} className={inputClass} />
          </Field>
          <Field id="location" label="Location" optional error={errors.location}>
            <input id="location" placeholder="e.g. Main hall" value={values.location} onChange={(e) => set("location", e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field id="nextStep" label="The one next step" error={errors.nextStep} help="What should people do? Keep it to one thing.">
          <input id="nextStep" placeholder="e.g. Register at the link before January 10" value={values.nextStep} onChange={(e) => set("nextStep", e.target.value)} className={inputClass} />
        </Field>
        <Field id="link" label="Link" optional error={errors.link}>
          <input id="link" type="url" inputMode="url" placeholder="https://" value={values.link} onChange={(e) => set("link", e.target.value)} className={inputClass} />
        </Field>
      </Section>

      <Section step={3} title="When it runs" hint="Requests are due by Tuesday at 11:59 PM to make that Sunday. Only Sundays you can still make are listed.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="startSunday" label="First Sunday" error={errors.startSunday}>
            <select id="startSunday" value={values.startSunday} onChange={(e) => setStart(e.target.value)} className={inputClass} disabled={!sundays.length}>
              {sundays.map((s) => <option key={s} value={s}>{formatSunday(s)}</option>)}
            </select>
          </Field>
          <Field id="endSunday" label="Last Sunday" error={errors.endSunday} help={runCount > 0 ? `Runs ${runCount} Sunday${runCount > 1 ? "s" : ""}` : undefined}>
            <select id="endSunday" value={values.endSunday} onChange={(e) => set("endSunday", e.target.value)} className={inputClass} disabled={!endOptions.length}>
              {endOptions.map((s) => <option key={s} value={s}>{formatSunday(s)}</option>)}
            </select>
          </Field>
        </div>
        {eventOutsideRun && (
          <p className="rounded-lg bg-gold/10 p-3 text-sm text-navy">
            Your event date falls outside these Sundays. Double-check the dates before you send this.
          </p>
        )}
      </Section>

      <Section step={4} title="Where should it appear?" hint="Choose all that apply. The media team makes the final call on placement.">
        <ChoiceCards name="placements" multiple options={PLACEMENT_OPTIONS} selected={placements} onChange={togglePlacement} error={errors.placements} />
      </Section>

      <Section step={5} title="Design">
        <ChoiceCards name="designChoice" options={DESIGN_OPTIONS} value={designChoice} onChange={setDesignChoice} error={errors.designChoice} />
        {designChoice === "have" && (
          <FileUploadField id="designFiles" label="Your design" accept={DESIGN_ACCEPT} allowedTypes={DESIGN_TYPES} maxFiles={3} help="JPG, PNG, PDF, or MP4/MOV up to 60 seconds. Up to 3 files, 100 MB each." error={errors.designFiles} onChange={setDesignUpload} />
        )}
        {designChoice === "need" && (
          <>
            <Field id="designBrief" label="What do you have in mind?" error={errors.designBrief} help="Colours, mood, the words that must be on it, anything you’ve seen and liked.">
              <textarea id="designBrief" rows={4} value={values.designBrief} onChange={(e) => set("designBrief", e.target.value)} className={`${inputClass} resize-y`} />
            </Field>
            <FileUploadField id="referenceFiles" label="Reference images (optional)" accept={IMAGE_ACCEPT} allowedTypes={IMAGE_TYPES} maxFiles={3} help="Photos, logos or examples. Up to 3." error={errors.referenceFiles} onChange={setReferenceUpload} />
          </>
        )}
      </Section>

      <Section step={6} title="Voiceover" hint="Every announcement is 60 seconds or less.">
        <ChoiceCards name="audioChoice" options={AUDIO_OPTIONS} value={audioChoice} onChange={setAudioChoice} error={errors.audioChoice} />
        {audioChoice === "script" && <ScriptField value={values.script} onChange={(v) => set("script", v)} error={errors.script} />}
        {audioChoice === "recorded" && (
          <FileUploadField id="audioFile" label="Your recording" accept={AUDIO_ACCEPT} allowedTypes={AUDIO_TYPES} maxFiles={1} help="MP3, M4A, WAV or AAC. 60 seconds max." error={errors.audioFile} onChange={setAudioUpload} />
        )}
      </Section>

      <Section step={7} title="Anything else?">
        <Field id="notes" label="Notes for the media team" optional error={errors.notes}>
          <textarea id="notes" rows={3} value={values.notes} onChange={(e) => set("notes", e.target.value)} className={`${inputClass} resize-y`} />
        </Field>
      </Section>

      <div className="rounded-2xl bg-navy p-6 sm:p-8">
        {Object.keys(errors).length > 0 && (
          <div id="form-errors" tabIndex={-1} role="alert" className="mb-5 rounded-lg bg-white p-4 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
            <p className="text-sm font-bold text-burgundy">
              {Object.keys(errors).length === 1 ? "1 thing to fix" : `${Object.keys(errors).length} things to fix`}
            </p>
            <ul className="mt-2 space-y-1 text-sm">
              {Object.entries(errors).map(([key, message]) => (
                <li key={key}>
                  <a href={`#${key}`} onClick={(e) => { e.preventDefault(); const el = document.getElementById(key); el?.scrollIntoView({ block: "center" }); el?.focus(); }} className="font-medium text-navy underline underline-offset-2">
                    {FIELD_LABELS[key] ?? key}
                  </a>
                  <span className="text-subtext">: {message}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {formError && <p role="alert" className="mb-4 text-sm font-medium text-gold">{formError}</p>}
        {uploadFailed && <p className="mb-4 text-sm text-white/80">One of your files didn’t upload. Retry it or remove it to continue.</p>}
        <button
          type="submit"
          disabled={sending || uploading || uploadFailed || scriptTooLong || !sundays.length}
          className="w-full rounded-lg bg-gold px-6 py-4 text-base font-bold text-navy transition-colors hover:bg-gold-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {sending ? "Sending…" : uploading ? "Waiting for uploads…" : "Submit announcement"}
        </button>
        <p className="mt-3 text-center text-xs text-white/60">
          Submitting is a request. The media team and the pastors decide what’s shared each Sunday.
        </p>
      </div>
    </form>
  );
}

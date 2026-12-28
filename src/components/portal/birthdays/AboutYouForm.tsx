"use client";

import { type FormEvent, useState } from "react";
import { saveMyDetails } from "@/lib/portal/birthdays/actions";
import { MONTHS, isValidMonthDay } from "@/lib/portal/birthdays/dates";
import type { MyDetails } from "@/lib/portal/birthdays/load";
import { PREFERRED_NAME_MAX } from "@/lib/portal/birthdays/schema";
import { FormMessage, SubmitButton, fieldError } from "../auth/fields";
import { usePortalAction } from "../auth/usePortalAction";
import { RING } from "../ui";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";
import { useViewAs } from "../view-as/ViewAsContext";

const FOCUS = `${RING} focus-visible:outline-navy`;
const COPY = "Staff see the month and day on the home page, calendar and directory. Only super admins see the year.";
const SHARE_LABEL = "Share my birthday";
const NOT_SHARE_LABEL = "I\u2019d rather not share";
const NAME_HINT = "Like Sis. Monique or Deacon Ray. Leave it blank to use your name.";
const CHOOSE = "Choose whether to share your birthday.";
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

type Share = "yes" | "no" | null;
type Defaults = { preferredName: string; share: Share; month: string; day: string; year: string };

type Props = {
  mode: "gate" | "account";
  fullName: string;
  initial: MyDetails;
  /** Gate only: where to go after saving. Already passed through safePortalNext. */
  next?: string;
  /** Dev preview: renders and toggles, never calls the server. */
  preview?: boolean;
};

// A preview submits nowhere: no server call, nothing saved.
const noSave = () => {};

const asShare = (v: string | undefined): Share => (v === "yes" || v === "no" ? v : null);
const str = (n: number | null) => (n === null ? "" : String(n));

function initialDefaults(initial: MyDetails, mode: Props["mode"]): Defaults {
  return {
    // The full name is only the placeholder. The gate starts empty; My account shows what was saved.
    preferredName: mode === "gate" ? "" : (initial.preferredName ?? ""),
    // Neither choice is pre-selected until the person has answered once.
    share: initial.answered ? (initial.month !== null ? "yes" : "no") : null,
    month: str(initial.month),
    day: str(initial.day),
    year: str(initial.year),
  };
}

function inputClass(error: string | undefined): string {
  return `min-h-11 w-full rounded border bg-white px-3 py-2 text-darktext ${error ? "border-burgundy" : "border-line"} ${FOCUS}`;
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  return message ? (
    <p id={id} role="alert" className="mt-1 text-sm text-burgundy">
      {message}
    </p>
  ) : null;
}

function Choice({
  value,
  label,
  checked,
  invalid,
  describedBy,
  onPick,
}: {
  value: "yes" | "no";
  label: string;
  checked: boolean;
  invalid: boolean;
  describedBy: string;
  onPick: () => void;
}) {
  const id = `about-share-${value}`;
  return (
    // The whole 44px row is the label, so a tap anywhere on it picks the choice.
    <label htmlFor={id} className={`flex min-h-11 flex-1 cursor-pointer items-center gap-3 rounded border ${invalid ? "border-burgundy" : "border-line"} px-3 text-sm text-darktext has-[:checked]:border-navy has-[:checked]:bg-offwhite`}>
      <input id={id} type="radio" name="share" value={value} checked={checked} onChange={onPick} aria-describedby={describedBy} className={`h-5 w-5 shrink-0 accent-navy ${FOCUS}`} />
      <span>{label}</span>
    </label>
  );
}

type DateValues = { month: string; day: string; year: string };

function DateFields({
  values,
  onChange,
  errors,
}: {
  values: DateValues;
  onChange: (next: DateValues) => void;
  errors: { month?: string; day?: string; year?: string };
}) {
  const { month, day, year } = values;
  const days = month ? DAYS.filter((d) => isValidMonthDay(Number(month), d)) : DAYS;

  function pickMonth(value: string) {
    // Keep the day only if the new month has it.
    const keepDay = !value || !day || isValidMonthDay(Number(value), Number(day));
    onChange({ ...values, month: value, day: keepDay ? day : "" });
  }

  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-3">
      <div>
        <label htmlFor="about-month" className="mb-1 block text-sm font-semibold text-navy">
          Month
        </label>
        <select
          id="about-month"
          name="month"
          value={month}
          onChange={(e) => pickMonth(e.target.value)}
          aria-invalid={errors.month ? true : undefined}
          aria-describedby={errors.month ? "about-month-error" : undefined}
          className={inputClass(errors.month)}
        >
          <option value="">Month</option>
          {MONTHS.map((name, i) => (
            <option key={name} value={String(i + 1)}>
              {name}
            </option>
          ))}
        </select>
        <FieldError id="about-month-error" message={errors.month} />
      </div>
      <div>
        <label htmlFor="about-day" className="mb-1 block text-sm font-semibold text-navy">
          Day
        </label>
        <select
          id="about-day"
          name="day"
          value={day}
          onChange={(e) => onChange({ ...values, day: e.target.value })}
          aria-invalid={errors.day ? true : undefined}
          aria-describedby={errors.day ? "about-day-error" : undefined}
          className={inputClass(errors.day)}
        >
          <option value="">Day</option>
          {days.map((d) => (
            <option key={d} value={String(d)}>
              {d}
            </option>
          ))}
        </select>
        <FieldError id="about-day-error" message={errors.day} />
      </div>
      <div>
        <label htmlFor="about-year" className="mb-1 block text-sm font-semibold text-navy">
          Year<span className="font-normal text-subtext"> (optional)</span>
        </label>
        <input
          id="about-year"
          name="year"
          type="text"
          inputMode="numeric"
          autoComplete="bday-year"
          maxLength={4}
          value={year}
          onChange={(e) => onChange({ ...values, year: e.target.value })}
          aria-invalid={errors.year ? true : undefined}
          aria-describedby={errors.year ? "about-year-error" : undefined}
          className={inputClass(errors.year)}
        />
        <FieldError id="about-year-error" message={errors.year} />
      </div>
    </div>
  );
}

/** The About you answers: a preferred name and a birthday, or a plain "I'd rather not share". */
export function AboutYouForm({ mode, fullName, initial, next, preview = false }: Props) {
  const [{ result, values, attempt }, formAction] = usePortalAction(saveMyDetails);
  const { readOnly, firstName } = useViewAs();
  // After a submit the form remounts: show what was just entered, not the old props.
  const defaults: Defaults =
    attempt > 0
      ? {
          preferredName: values.preferredName ?? "",
          share: asShare(values.share),
          month: values.month ?? "",
          day: values.day ?? "",
          year: values.year ?? "",
        }
      : initialDefaults(initial, mode);
  const [share, setShare] = useState<Share>(defaults.share);
  // Held here, not in DateFields, so switching to not sharing and back keeps what was typed.
  // DateFields unmounts on "no", so a hidden birthday is never posted.
  const [date, setDate] = useState<DateValues>({ month: defaults.month, day: defaults.day, year: defaults.year });
  const [blocked, setBlocked] = useState(false);
  const shown = blocked ? null : result;
  const nameError = fieldError(shown, "preferredName");
  const shareError = blocked ? CHOOSE : fieldError(shown, "share");

  const shareInvalid = shareError !== undefined;
  const shareDescribedBy = shareInvalid ? "about-birthday-copy about-share-error" : "about-birthday-copy";

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (readOnly) {
      event.preventDefault();
      return;
    }
    // Save is blocked until one of the two answers is picked.
    if (share === null) {
      event.preventDefault();
      setBlocked(true);
      return;
    }
    setBlocked(false);
    if (preview) event.preventDefault();
  }

  function pick(value: "yes" | "no") {
    setShare(value);
    setBlocked(false);
  }

  return (
    <form action={preview || readOnly ? noSave : formAction} onSubmit={onSubmit} noValidate key={attempt}>
      <ReadOnlyNote firstName={firstName} />
      <FormMessage result={shown} />
      {mode === "gate" && next ? <input type="hidden" name="next" value={next} /> : null}
      <div className="mb-6">
        <label htmlFor="about-name" className="mb-1 block text-sm font-semibold text-navy">
          What should we call you?<span className="font-normal text-subtext"> (optional)</span>
        </label>
        <p id="about-name-hint" className="mb-1 max-w-[56ch] text-sm text-subtext">
          {NAME_HINT}
        </p>
        <input
          id="about-name"
          name="preferredName"
          type="text"
          autoComplete="nickname"
          maxLength={PREFERRED_NAME_MAX}
          placeholder={fullName}
          defaultValue={defaults.preferredName}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "about-name-hint about-name-error" : "about-name-hint"}
          className={`${inputClass(nameError)} placeholder:italic placeholder:text-subtext`}
        />
        <FieldError id="about-name-error" message={nameError} />
      </div>
      <fieldset className="mb-6" aria-invalid={shareInvalid ? true : undefined} aria-describedby={shareError ? "about-birthday-copy about-share-error" : "about-birthday-copy"}>
        <legend className="mb-1 text-sm font-semibold text-navy">Your birthday</legend>
        <p id="about-birthday-copy" className="mb-3 max-w-[56ch] text-sm text-subtext">
          {COPY}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Choice value="yes" label={SHARE_LABEL} checked={share === "yes"} invalid={shareInvalid} describedBy={shareDescribedBy} onPick={() => pick("yes")} />
          <Choice value="no" label={NOT_SHARE_LABEL} checked={share === "no"} invalid={shareInvalid} describedBy={shareDescribedBy} onPick={() => pick("no")} />
        </div>
        <FieldError id="about-share-error" message={shareError} />
        {share === "yes" ? (
          <DateFields
            values={date}
            onChange={setDate}
            errors={{ month: fieldError(shown, "month"), day: fieldError(shown, "day"), year: fieldError(shown, "year") }}
          />
        ) : null}
      </fieldset>
      <SubmitButton>{mode === "gate" ? "Save" : "Save about you"}</SubmitButton>
    </form>
  );
}

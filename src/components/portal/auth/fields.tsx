"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { buttonClass } from "../ui";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

type TextFieldProps = {
  name: string;
  /** Needed when two forms on one page share a field name. */
  id?: string;
  label: string;
  type?: "text" | "email" | "password" | "tel";
  autoComplete?: string;
  required?: boolean;
  maxLength?: number;
  minLength?: number;
  hint?: string;
  error?: string;
  defaultValue?: string;
};

export function TextField({ name, id: idProp, label, type = "text", hint, error, required, ...rest }: TextFieldProps) {
  const id = idProp ?? `field-${name}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-navy">
        {label}
        {required ? null : <span className="font-normal text-subtext"> (optional)</span>}
      </label>
      {hint ? (
        <p id={hintId} className="mb-1 max-w-[56ch] text-xs text-subtext">
          {hint}
        </p>
      ) : null}
      <input
        id={id}
        name={name}
        type={type}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`min-h-11 w-full rounded border bg-white px-3 py-2 text-darktext ${error ? "border-burgundy" : "border-line"} ${FOCUS}`}
        {...rest}
      />
      {error ? (
        <p id={errorId} className="mt-1 text-sm text-burgundy">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Checkbox({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  const id = `field-${name}`;
  return (
    // The whole 44px row is the label, so a tap anywhere on it toggles the box.
    <label htmlFor={id} className="mb-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-darktext">
      <input
        id={id}
        name={name}
        type="checkbox"
        defaultChecked={defaultChecked}
        className={`h-5 w-5 shrink-0 accent-navy ${FOCUS}`}
      />
      <span>{label}</span>
    </label>
  );
}

/**
 * Submit button. With two submit buttons on one form, each one shows
 * "Please wait…" only when it was the one pressed. That is tracked with a click
 * flag, not a `name`/`value` pair: React drops `name` from server HTML when a
 * button has a function `formAction`, which made hydration warn.
 */
export function SubmitButton({
  children,
  variant = "primary",
  formAction,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary" | "quiet";
  /** Sends this button's submission to a different action than the form's. */
  formAction?: (formData: FormData) => void;
}) {
  const { pending } = useFormStatus();
  const [clicked, setClicked] = useState(false);
  // Clear the flag when a submission ends: adjust state during render on the
  // pending change, not in an effect.
  const [wasPending, setWasPending] = useState(pending);
  if (pending !== wasPending) {
    setWasPending(pending);
    if (!pending) setClicked(false);
  }
  const busy = pending && clicked;
  const look = variant === "quiet" ? buttonClass("quiet", "w-full underline underline-offset-2") : buttonClass(variant, "w-full text-base");
  return (
    <button
      type="submit"
      formAction={formAction}
      onClick={() => setClicked(true)}
      onBlur={() => {
        if (!pending) setClicked(false);
      }}
      disabled={pending}
      aria-disabled={pending}
      className={look}
    >
      {busy ? "Please wait…" : children}
    </button>
  );
}

/** Form-level outcome. Errors are announced assertively, confirmations politely. */
export function FormMessage({ result }: { result: ActionResult | null }) {
  if (!result) return null;
  if (result.ok) {
    return result.message ? (
      <p role="status" className="mb-4 rounded border border-navy/20 bg-offwhite px-3 py-2 text-sm text-navy">
        {result.message}
      </p>
    ) : null;
  }
  return (
    <p role="alert" className="mb-4 rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
      {result.error}
      {result.link ? (
        <>
          {" "}
          <TextLink href={result.link.href}>{result.link.label}</TextLink>
        </>
      ) : null}
    </p>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mb-4 rounded border border-gold bg-gold/10 px-3 py-2 text-sm text-navy">
      {children}
    </p>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={`inline-flex min-h-11 items-center font-semibold text-burgundy underline underline-offset-2 ${FOCUS}`}>
      {children}
    </Link>
  );
}

/** The error message for a field, or undefined. */
export const fieldError = (result: ActionResult | null, name: string) =>
  result && !result.ok ? result.fieldErrors?.[name] : undefined;

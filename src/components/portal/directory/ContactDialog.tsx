"use client";

import { type FormEvent, type RefObject, useEffect, useId, useRef, useState, useTransition } from "react";
import { contactPerson, type ContactResult } from "@/lib/portal/directory/actions";
import { CONTACT_LIMIT_MESSAGE, MESSAGE_MAX, MESSAGE_MIN } from "@/lib/portal/directory/schema";
import { INPUT } from "../calendar/FormControls";
import { Alert, Button } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

export type ContactTarget = { id: string; name: string };

/** Dev preview only: start in this state and never call the server. */
export type ContactPreview = { error?: string; done?: string };

type Props = {
  target: ContactTarget | null;
  /** The button that opened the dialog; focus goes back there on close. */
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  preview?: ContactPreview;
};

const count = new Intl.NumberFormat("en-CA");

/**
 * A modal "Contact me" form on the native <dialog>: focus moves into the
 * message box on open, Escape closes it, and focus returns to the button that
 * opened it. The recipient's address never reaches the browser.
 */
export function ContactDialog({ target, returnFocus, onClose, preview }: Props) {
  const { readOnly, firstName } = useViewAs();
  const ref = useRef<HTMLDialogElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Bumped on every close, so a reply for an earlier opening is dropped.
  const session = useRef(0);
  const ids = useId();
  const [pending, startTransition] = useTransition();
  const [length, setLength] = useState(0);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(preview?.error ?? null);
  const [done, setDone] = useState<string | null>(preview?.done ?? null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (target && !dialog.open) {
      dialog.showModal();
      messageRef.current?.focus();
    }
    if (!target && dialog.open) dialog.close();
  }, [target]);

  function handleClose() {
    session.current += 1;
    formRef.current?.reset();
    setLength(0);
    setFieldError(null);
    setError(null);
    setDone(null);
    onClose();
    returnFocus.current?.focus();
  }

  function settle(opened: number, out: ContactResult) {
    if (opened !== session.current) return;
    if (out.ok) {
      setDone(out.message);
      return;
    }
    setFieldError(out.fieldErrors?.message ?? null);
    setError(out.fieldErrors?.message ? null : out.error);
    messageRef.current?.focus();
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target || readOnly) return;
    const message = String(new FormData(e.currentTarget).get("message") ?? "");
    setFieldError(null);
    setError(null);
    if (preview) {
      setError(CONTACT_LIMIT_MESSAGE);
      return;
    }
    const opened = session.current;
    startTransition(async () => settle(opened, await contactPerson({ toProfileId: target.id, message })));
  }

  const titleId = `${ids}-title`;
  const hintId = `${ids}-hint`;
  const errorId = `${ids}-error`;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={handleClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-lg bg-white p-0 text-navy shadow-xl backdrop:bg-navy/90 backdrop:backdrop-blur-sm"
    >
      <div className="border-t-4 border-gold p-6 sm:p-7">
        <h2 id={titleId} className="font-[family-name:var(--font-display)] text-2xl text-navy">
          {/* The name wraps as one unit, so a long surname never sits alone. */}
          Contact{target ? <> <span className="inline-block">{target.name}</span></> : null}
        </h2>
        {done ? (
          <div className="mt-4 space-y-5">
            <p role="status" className="rounded border border-gold/60 bg-gold/15 px-4 py-3 font-semibold text-navy">
              {done}
            </p>
            <form method="dialog" className="flex justify-end">
              <Button type="submit" autoFocus>
                Done
              </Button>
            </form>
          </div>
        ) : (
          <form ref={formRef} onSubmit={onSubmit} noValidate className="mt-2 space-y-4">
            <p className="text-sm text-subtext">
              We’ll email your message to them with your name. They reply to your email, and their address stays private.
            </p>
            {error ? <Alert>{error}</Alert> : null}
            <ReadOnlyNote firstName={firstName} className="" />
            <div className="flex flex-col gap-1">
              <label htmlFor={`${ids}-message`} className="text-sm font-semibold text-navy">
                Your message
              </label>
              <textarea
                ref={messageRef}
                id={`${ids}-message`}
                name="message"
                rows={6}
                maxLength={MESSAGE_MAX}
                required
                onChange={(e) => setLength(e.currentTarget.value.length)}
                aria-describedby={fieldError ? `${errorId} ${hintId}` : hintId}
                aria-invalid={fieldError ? true : undefined}
                className={`${INPUT} ${fieldError ? "border-burgundy" : "border-line"} resize-y`}
              />
              {fieldError ? (
                <p id={errorId} role="alert" className="text-sm font-semibold text-burgundy">
                  {fieldError}
                </p>
              ) : null}
              <p id={hintId} className="max-w-[56ch] text-xs text-subtext">
                {MESSAGE_MIN} to {count.format(MESSAGE_MAX)} characters. {count.format(length)} used.
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="secondary" onClick={() => ref.current?.close()}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || readOnly}>
                {pending ? "Sending…" : "Send message"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

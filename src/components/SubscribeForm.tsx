"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

interface SubscribeFormProps {
  variant?: "light" | "dark";
}

export default function SubscribeForm({ variant = "light" }: SubscribeFormProps) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const fieldId = useId();
  // The form is replaced by the confirmation: move focus there so it's heard.
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (status === "success") confirmationRef.current?.focus();
  }, [status]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus("loading");

    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      if (res.ok) {
        setStatus("success");
        setEmail("");
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    }
  }

  if (status === "success") {
    return (
      <p ref={confirmationRef} tabIndex={-1} className={`text-sm focus:outline-none ${variant === "dark" ? "text-gold-dark" : "text-gold"}`}>
        You&rsquo;re subscribed! We&rsquo;ll keep you in the loop.
      </p>
    );
  }

  // Gold on the navy footer, navy on the light band: a 2px outline either way, never colour alone.
  const focus = `focus-visible:outline-2 focus-visible:outline-offset-2 ${variant === "dark" ? "focus-visible:outline-navy" : "focus-visible:outline-gold"}`;
  const inputClass = variant === "dark"
    ? `w-full min-w-0 rounded-lg border border-silver/50 bg-white px-4 py-2.5 text-sm text-darktext placeholder-subtext/50 transition-colors focus:border-gold ${focus}`
    : `w-full min-w-0 rounded-lg border border-white/20 bg-white/5 px-4 py-2.5 text-sm text-white placeholder-white/40 transition-colors focus:border-gold ${focus}`;

  const errorColour = variant === "dark" ? "text-burgundy" : "text-red-300";

  return (
    <div>
      <form onSubmit={handleSubmit} className="flex gap-2">
        <label htmlFor={fieldId} className="sr-only">
          Email address
        </label>
        <input
          id={fieldId}
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Your email"
          className={inputClass}
        />
        <button
          type="submit"
          disabled={status === "loading"}
          className={`shrink-0 rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-navy transition-colors hover:bg-gold-dark disabled:opacity-60 ${focus}`}
        >
          {status === "loading" ? "..." : "Subscribe"}
        </button>
      </form>
      {status === "error" && (
        <p role="alert" className={`mt-2 text-sm ${errorColour}`}>
          We couldn&rsquo;t subscribe you just now. Please try again in a few minutes.
        </p>
      )}
    </div>
  );
}

"use client";

import { Turnstile } from "@marsidev/react-turnstile";
import { useState } from "react";
import { signUp } from "@/lib/portal/auth/actions";
import { turnstileSiteKey } from "@/lib/portal/env";
import { FormMessage, SubmitButton, TextField, fieldError } from "./fields";
import { usePortalAction } from "./usePortalAction";

/** Public site key, read through env.ts. Without it the form runs without a security check (local and previews). */
const SITE_KEY = turnstileSiteKey();

export function SignUpForm() {
  const [{ result, values, attempt }, formAction] = usePortalAction(signUp);
  // Tagged with its attempt, so a spent token from the last try is never resent.
  const [token, setToken] = useState({ attempt: 0, value: "" });
  const setCurrent = (value: string) => setToken({ attempt, value });
  const err = (name: string) => fieldError(result, name);

  if (result?.ok) return <FormMessage result={result} />;

  return (
    <form action={formAction} noValidate>
      <FormMessage result={result} />
      <TextField name="fullName" label="Full name" autoComplete="name" required maxLength={80} defaultValue={values.fullName} error={err("fullName")} />
      <TextField name="email" label="Email" type="email" autoComplete="email" required maxLength={254} defaultValue={values.email} error={err("email")} />
      <TextField name="phone" label="Phone" type="tel" autoComplete="tel" maxLength={20} defaultValue={values.phone} error={err("phone")} />
      <TextField name="roleTitle" label="Role or title" hint="For example, Youth Pastor or Media Team Lead." maxLength={80} defaultValue={values.roleTitle} error={err("roleTitle")} />
      <TextField name="ministries" label="Ministries you serve in" hint="Separate them with commas." maxLength={300} defaultValue={values.ministries} error={err("ministries")} />
      <TextField name="password" label="Password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} hint="At least 10 characters." error={err("password")} />
      <input type="hidden" name="turnstileToken" value={token.attempt === attempt ? token.value : ""} />
      {SITE_KEY ? (
        <div className="mb-4">
          <Turnstile
            // A token works once, so every attempt gets a fresh widget.
            key={attempt}
            siteKey={SITE_KEY}
            options={{ action: "portal-signup", size: "flexible", theme: "light" }}
            onSuccess={setCurrent}
            onExpire={() => setCurrent("")}
            onError={() => setCurrent("")}
          />
        </div>
      ) : null}
      <SubmitButton>Request access</SubmitButton>
    </form>
  );
}

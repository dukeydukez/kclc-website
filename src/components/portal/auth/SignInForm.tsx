"use client";

import { useFormStatus } from "react-dom";
import { sendMagicLink, signIn } from "@/lib/portal/auth/actions";
import { buttonClass } from "../ui";
import { Checkbox, FormMessage, SubmitButton, TextField, TextLink, fieldError } from "./fields";
import { usePortalAction } from "./usePortalAction";

/** Text-style second submit: sends the magic link from the same email field. */
function MagicLinkButton({ action }: { action: (formData: FormData) => void }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" formAction={action} disabled={pending} className={buttonClass("quiet", "w-full")}>
      Email me a sign-in link instead
    </button>
  );
}

/**
 * One email field serves both ways in: the password form (Sign in) and the
 * magic link (formAction on the second button). The magic-link action reads
 * the same `email` and `next` fields it always has.
 */
export function SignInForm({ next }: { next: string }) {
  const [{ result, values }, formAction] = usePortalAction(signIn);
  const [magic, magicAction] = usePortalAction(sendMagicLink);
  const email = magic.values.email ?? values.email;

  return (
    <form action={formAction} noValidate>
      <FormMessage result={result} />
      <FormMessage result={magic.result} />
      <input type="hidden" name="next" value={next} />
      <TextField
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        required
        maxLength={254}
        defaultValue={email}
        error={fieldError(magic.result, "email")}
      />
      <TextField name="password" label="Password" type="password" autoComplete="current-password" required maxLength={128} />
      <Checkbox name="keepSignedIn" label="Keep me signed in on this device" />
      <SubmitButton>Sign in</SubmitButton>
      <div className="mt-2">
        <MagicLinkButton action={magicAction} />
      </div>
      <p className="mt-3 text-center text-sm">
        <TextLink href="/portal/forgot">Forgot your password?</TextLink>
      </p>
    </form>
  );
}

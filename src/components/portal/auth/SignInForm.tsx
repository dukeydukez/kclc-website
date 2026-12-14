"use client";

import { sendMagicLink, signIn } from "@/lib/portal/auth/actions";
import { Checkbox, FormMessage, SubmitButton, TextField, TextLink, fieldError } from "./fields";
import { latestState, usePortalAction } from "./usePortalAction";

/**
 * One email field serves both ways in: the password form (Sign in) and the
 * magic link (formAction on the second button). The magic-link action reads
 * the same `email` and `next` fields it always has.
 */
export function SignInForm({ next }: { next: string }) {
  const [password, formAction] = usePortalAction(signIn);
  const [magic, magicAction] = usePortalAction(sendMagicLink);
  // Only the most recent attempt speaks, whichever button it came from.
  const latest = latestState(password, magic);

  return (
    <form action={formAction} noValidate>
      <FormMessage result={latest?.result ?? null} />
      <input type="hidden" name="next" value={next} />
      <TextField
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        required
        maxLength={254}
        defaultValue={latest?.values.email}
        error={latest === magic ? fieldError(magic.result, "email") : undefined}
      />
      <TextField name="password" label="Password" type="password" autoComplete="current-password" required maxLength={128} />
      <Checkbox name="keepSignedIn" label="Keep me signed in on this device" />
      <SubmitButton>Sign in</SubmitButton>
      <div className="mt-2">
        <SubmitButton variant="quiet" intent="magic" formAction={magicAction}>
          Email me a sign-in link instead
        </SubmitButton>
      </div>
      <p className="mt-3 text-center text-sm">
        <TextLink href="/portal/forgot">Forgot your password?</TextLink>
      </p>
    </form>
  );
}

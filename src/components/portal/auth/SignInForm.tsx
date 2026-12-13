"use client";

import { sendMagicLink, signIn } from "@/lib/portal/auth/actions";
import { Checkbox, FormMessage, SubmitButton, TextField, TextLink, fieldError } from "./fields";
import { usePortalAction } from "./usePortalAction";

export function SignInForm({ next }: { next: string }) {
  const [{ result, values }, formAction] = usePortalAction(signIn);
  const [magic, magicAction] = usePortalAction(sendMagicLink);

  return (
    <>
      <form action={formAction} noValidate>
        <FormMessage result={result} />
        <input type="hidden" name="next" value={next} />
        <TextField name="email" label="Email" type="email" autoComplete="email" required maxLength={254} defaultValue={values.email} />
        <TextField name="password" label="Password" type="password" autoComplete="current-password" required maxLength={128} />
        <Checkbox name="keepSignedIn" label="Keep me signed in on this device" />
        <SubmitButton>Sign in</SubmitButton>
        <p className="mt-3 text-center text-sm">
          <TextLink href="/portal/forgot">Forgot your password?</TextLink>
        </p>
      </form>

      <form action={magicAction} noValidate className="mt-6 border-t border-silver pt-6" aria-labelledby="magic-heading">
        <h2 id="magic-heading" className="mb-2 text-sm font-semibold text-navy">
          Or get a sign-in link by email
        </h2>
        <FormMessage result={magic.result} />
        <input type="hidden" name="next" value={next} />
        <TextField
          name="email"
          id="field-magic-email"
          label="Email for the link"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          defaultValue={magic.values.email}
          error={fieldError(magic.result, "email")}
        />
        <SubmitButton variant="secondary">Email me a link</SubmitButton>
      </form>
    </>
  );
}

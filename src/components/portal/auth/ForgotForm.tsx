"use client";

import { requestReset } from "@/lib/portal/auth/actions";
import { FormMessage, SubmitButton, TextField, fieldError } from "./fields";
import { usePortalAction } from "./usePortalAction";

export function ForgotForm() {
  const [{ result, values }, formAction] = usePortalAction(requestReset);
  if (result?.ok) return <FormMessage result={result} />;

  return (
    <form action={formAction} noValidate>
      <FormMessage result={result} />
      <TextField
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        required
        maxLength={254}
        defaultValue={values.email}
        error={fieldError(result, "email")}
      />
      <SubmitButton>Send reset link</SubmitButton>
    </form>
  );
}

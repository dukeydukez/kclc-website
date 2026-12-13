"use client";

import { updatePassword } from "@/lib/portal/auth/actions";
import { FormMessage, SubmitButton, TextField, fieldError } from "./fields";
import { usePortalAction } from "./usePortalAction";

export function ResetForm() {
  const [{ result }, formAction] = usePortalAction(updatePassword);

  return (
    <form action={formAction} noValidate>
      <FormMessage result={result} />
      <TextField
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        minLength={10}
        maxLength={128}
        hint="At least 10 characters."
        error={fieldError(result, "password")}
      />
      <TextField
        name="confirmPassword"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        required
        maxLength={128}
        error={fieldError(result, "confirmPassword")}
      />
      <SubmitButton>Save password</SubmitButton>
    </form>
  );
}

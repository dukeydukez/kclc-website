"use client";

import { updateProfile } from "@/lib/portal/account/actions";
import { Checkbox, FormMessage, SubmitButton, TextField, fieldError } from "../auth/fields";
import { usePortalAction } from "../auth/usePortalAction";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";
import { useViewAs } from "../view-as/ViewAsContext";

export type ProfileDefaults = {
  fullName: string;
  phone: string;
  roleTitle: string;
  directoryShowEmail: boolean;
  directoryShowPhone: boolean;
  emailAnnouncements: boolean;
  emailDigest: boolean;
};

// A preview submits nowhere: no server call, nothing saved.
const noSave = () => {};

export function ProfileForm({ initial, preview = false }: { initial: ProfileDefaults; preview?: boolean }) {
  const [{ result, values, attempt }, formAction] = usePortalAction(updateProfile);
  const { readOnly, firstName } = useViewAs();
  // After a submit, the form resets: show what was just entered, not the old props.
  const text = (name: "fullName" | "phone" | "roleTitle") => (attempt > 0 ? (values[name] ?? "") : initial[name]);
  const flag = (name: "directoryShowEmail" | "directoryShowPhone" | "emailAnnouncements" | "emailDigest") =>
    attempt > 0 ? values[name] === "on" : initial[name];

  return (
    <form action={preview || readOnly ? noSave : formAction} noValidate key={attempt}>
      <ReadOnlyNote firstName={firstName} />
      <FormMessage result={result} />
      {/* Disabled as a whole while viewing as someone, Save included. */}
      <fieldset disabled={readOnly} className="contents">
        <TextField name="fullName" label="Full name" autoComplete="name" required maxLength={80} defaultValue={text("fullName")} error={fieldError(result, "fullName")} />
        <TextField name="phone" label="Phone" type="tel" autoComplete="tel" maxLength={20} defaultValue={text("phone")} error={fieldError(result, "phone")} />
        <TextField name="roleTitle" label="Role or title" maxLength={80} defaultValue={text("roleTitle")} error={fieldError(result, "roleTitle")} />
        <fieldset className="mb-4">
          <legend className="mb-2 text-sm font-semibold text-navy">Staff directory and email</legend>
          <Checkbox name="directoryShowEmail" label="Show my email in the staff directory" defaultChecked={flag("directoryShowEmail")} />
          <Checkbox name="directoryShowPhone" label="Show my phone number in the staff directory" defaultChecked={flag("directoryShowPhone")} />
          <Checkbox name="emailAnnouncements" label="Email me new announcements" defaultChecked={flag("emailAnnouncements")} />
          <Checkbox name="emailDigest" label="Weekly digest email (Monday mornings)" defaultChecked={flag("emailDigest")} />
        </fieldset>
        <SubmitButton>Save profile</SubmitButton>
      </fieldset>
    </form>
  );
}

"use client";

import { useState, useTransition } from "react";
import { approvePerson, declinePerson } from "@/lib/portal/admin/actions";
import type { ActionResult } from "@/lib/portal/auth/schema";
import type { MinistryRole } from "@/lib/portal/database.aliases";
import { FormMessage } from "../auth/fields";
import { ActionButton } from "./ActionButton";
import { Field } from "./Field";
import { GRANTABLE_ROLES, INPUT, PRIMARY, ROLE_LABELS, type GrantableRole } from "./format";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

type Ministry = { id: string; name: string };

/** Church role and ministries for one waiting person, then Approve or Decline. */
export function ApproveForm({ personId, name, ministries }: { personId: string; name: string; ministries: Ministry[] }) {
  const { readOnly, firstName } = useViewAs();
  const [role, setRole] = useState<GrantableRole>("staff");
  const [picked, setPicked] = useState<Record<string, MinistryRole | undefined>>({});
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  const setMinistry = (id: string, value: string) =>
    setPicked((prev) => ({ ...prev, [id]: value === "lead" || value === "team" ? value : undefined }));

  const approve = () => {
    if (readOnly) return;
    startTransition(async () => {
      const memberships = Object.entries(picked)
        .filter((e): e is [string, MinistryRole] => e[1] !== undefined)
        .map(([ministryId, r]) => ({ ministryId, role: r }));
      setResult(await approvePerson({ profileId: personId, churchRole: role, memberships }));
    });
  };

  const roleId = `role-${personId}`;
  return (
    <div className="space-y-3">
      <FormMessage result={result} />
      <ReadOnlyNote firstName={firstName} />
      <Field label="Church role" htmlFor={roleId}>
        <select id={roleId} className={INPUT} value={role} onChange={(e) => setRole(e.target.value as GrantableRole)}>
          {GRANTABLE_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </Field>
      <fieldset>
        <legend className="mb-1 text-xs font-semibold text-navy">
          Ministries {role === "staff" ? "(choose at least one)" : "(optional)"}
        </legend>
        {ministries.length === 0 ? <p className="text-sm text-subtext">No ministries yet. Add one on the Ministries page.</p> : null}
        <ul className="grid gap-2 sm:grid-cols-2">
          {ministries.map((m) => {
            const id = `min-${personId}-${m.id}`;
            return (
              <li key={m.id} className="flex items-center justify-between gap-2">
                <label htmlFor={id} className="text-sm text-darktext">
                  {m.name}
                </label>
                <select id={id} className={INPUT} value={picked[m.id] ?? ""} onChange={(e) => setMinistry(m.id, e.target.value)}>
                  <option value="">Not a member</option>
                  <option value="team">Team</option>
                  <option value="lead">Lead</option>
                </select>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <div className="flex flex-wrap items-start gap-3">
        <button type="button" className={PRIMARY} onClick={approve} disabled={pending || readOnly}>
          {pending ? "Please wait…" : `Approve ${name}`}
        </button>
        <ActionButton
          label="Decline"
          tone="danger"
          confirm={`Decline ${name}? They’ll get an email saying so.`}
          action={() => declinePerson(personId)}
        />
      </div>
    </div>
  );
}

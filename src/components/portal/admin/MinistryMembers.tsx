"use client";

import { useState } from "react";
import { addMinistryMember, removeMinistryMember } from "@/lib/portal/admin/content-actions";
import type { MinistryEntry, MinistryOption } from "@/lib/portal/admin/load";
import type { MinistryRole } from "@/lib/portal/database.aliases";
import { SENSITIVE_COPY } from "@/lib/portal/files/sensitive";
import { FormMessage } from "../auth/fields";
import { ActionButton } from "./ActionButton";
import { Field } from "./Field";
import { INPUT, SECONDARY } from "./format";
import { useAdminRun } from "./useAdminRun";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

type Props = {
  ministry: MinistryEntry;
  people: MinistryOption[];
  /** A sensitive ministry's members are changed by super admins only (the database refuses anyone else). */
  superAdmin?: boolean;
  preview?: boolean;
};

export function MinistryMembers({ ministry, people, superAdmin = false, preview = false }: Props) {
  const locked = ministry.sensitive && !superAdmin;

  return (
    <div className="space-y-3">
      {ministry.members.length === 0 ? (
        <p className="text-sm text-subtext">No members yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Members of {ministry.name}</caption>
          <thead className="text-xs uppercase tracking-wide text-burgundy">
            <tr>
              <th scope="col" className="pb-1 pr-4">Person</th>
              <th scope="col" className="pb-1 pr-4">Role</th>
              {locked ? null : <th scope="col" className="pb-1"><span className="sr-only">Remove</span></th>}
            </tr>
          </thead>
          <tbody>
            {ministry.members.map((m) => (
              <tr key={m.profileId} className="border-t border-silver">
                <td className="py-2 pr-4">{m.fullName}</td>
                <td className="py-2 pr-4">{m.role === "lead" ? "Lead" : "Team"}</td>
                {locked ? null : (
                  <td className="py-2">
                    <ActionButton
                      label="Remove"
                      tone="danger"
                      confirm={`Remove ${m.fullName} from ${ministry.name}?`}
                      action={() => removeMinistryMember(ministry.id, m.profileId)}
                      preview={preview}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {locked ? (
        <p className="rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">{SENSITIVE_COPY.membersLocked}</p>
      ) : (
        <MemberForm ministryId={ministry.id} people={people} preview={preview} />
      )}
    </div>
  );
}

function MemberForm({ ministryId, people, preview }: { ministryId: string; people: MinistryOption[]; preview: boolean }) {
  const { readOnly, firstName } = useViewAs();
  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState<MinistryRole>("team");
  const { result, pending, run } = useAdminRun(preview);
  const personField = `add-person-${ministryId}`;
  const roleField = `add-role-${ministryId}`;
  return (
    <>
      <FormMessage result={result} />
      <ReadOnlyNote firstName={firstName} className="" />
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Add or change a member" htmlFor={personField}>
          <select id={personField} className={INPUT} value={personId} onChange={(e) => setPersonId(e.target.value)}>
            <option value="">Choose a person</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Role" htmlFor={roleField}>
          <select id={roleField} className={INPUT} value={role} onChange={(e) => setRole(e.target.value as MinistryRole)}>
            <option value="team">Team</option>
            <option value="lead">Lead</option>
          </select>
        </Field>
        <button
          type="button"
          className={SECONDARY}
          disabled={pending || readOnly || !personId}
          onClick={() => run(() => addMinistryMember({ ministryId, profileId: personId, role }), () => setPersonId(""))}
        >
          Save member
        </button>
      </div>
    </>
  );
}

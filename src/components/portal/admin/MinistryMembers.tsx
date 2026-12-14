"use client";

import { useState } from "react";
import { addMinistryMember, removeMinistryMember } from "@/lib/portal/admin/content-actions";
import type { MinistryEntry, MinistryOption } from "@/lib/portal/admin/load";
import type { MinistryRole } from "@/lib/portal/database.aliases";
import { FormMessage } from "../auth/fields";
import { ActionButton } from "./ActionButton";
import { Field } from "./Field";
import { INPUT, SECONDARY } from "./format";
import { useAdminRun } from "./useAdminRun";

export function MinistryMembers({ ministry, people, preview = false }: { ministry: MinistryEntry; people: MinistryOption[]; preview?: boolean }) {
  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState<MinistryRole>("team");
  const { result, pending, run } = useAdminRun(preview);
  const personField = `add-person-${ministry.id}`;
  const roleField = `add-role-${ministry.id}`;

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
              <th scope="col" className="pb-1"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {ministry.members.map((m) => (
              <tr key={m.profileId} className="border-t border-silver">
                <td className="py-2 pr-4">{m.fullName}</td>
                <td className="py-2 pr-4">{m.role === "lead" ? "Lead" : "Team"}</td>
                <td className="py-2">
                  <ActionButton
                    label="Remove"
                    tone="danger"
                    confirm={`Remove ${m.fullName} from ${ministry.name}?`}
                    action={() => removeMinistryMember(ministry.id, m.profileId)}
                    preview={preview}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <FormMessage result={result} />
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
          disabled={pending || !personId}
          onClick={() => run(() => addMinistryMember({ ministryId: ministry.id, profileId: personId, role }), () => setPersonId(""))}
        >
          Save member
        </button>
      </div>
    </div>
  );
}

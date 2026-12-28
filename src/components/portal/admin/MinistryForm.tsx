"use client";

import { useState } from "react";
import { createMinistry, updateMinistry } from "@/lib/portal/admin/content-actions";
import type { MinistryEntry } from "@/lib/portal/admin/load";
import { FormMessage } from "../auth/fields";
import { Field } from "./Field";
import { INPUT, PRIMARY } from "./format";
import { PlanSwitch } from "./PlanSwitch";
import { useAdminRun } from "./useAdminRun";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

/** Adds a ministry, or edits one when `ministry` is given. A preview never calls the server. */
export function MinistryForm({ ministry, preview = false }: { ministry?: MinistryEntry; preview?: boolean }) {
  const { readOnly, firstName } = useViewAs();
  const key = ministry?.id ?? "new";
  const [name, setName] = useState(ministry?.name ?? "");
  const [slug, setSlug] = useState(ministry?.slug ?? "");
  const [description, setDescription] = useState(ministry?.description ?? "");
  const [sortOrder, setSortOrder] = useState(String(ministry?.sortOrder ?? 0));
  const { result, pending, run } = useAdminRun(preview);

  const save = () => {
    const input = { name, slug, description, sortOrder };
    if (ministry) return run(() => updateMinistry({ ...input, id: ministry.id }));
    return run(() => createMinistry(input), () => {
      setName("");
      setSlug("");
      setDescription("");
      setSortOrder("0");
    });
  };

  return (
    <div className="space-y-3">
      <FormMessage result={result} />
      <ReadOnlyNote firstName={firstName} className="" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Name" htmlFor={`m-name-${key}`}>
          <input id={`m-name-${key}`} className={INPUT} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Short name (for links)" htmlFor={`m-slug-${key}`}>
          <input id={`m-slug-${key}`} className={INPUT} maxLength={60} placeholder="youth-ministry" value={slug} onChange={(e) => setSlug(e.target.value)} />
        </Field>
        <Field label="Order" htmlFor={`m-order-${key}`}>
          <input id={`m-order-${key}`} type="number" min={0} max={9999} className={INPUT} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </Field>
      </div>
      <Field label="Description (optional)" htmlFor={`m-desc-${key}`}>
        <textarea id={`m-desc-${key}`} rows={2} maxLength={2000} className={INPUT} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <button type="button" className={PRIMARY} disabled={pending || readOnly} onClick={save}>
        {pending ? "Please wait…" : ministry ? "Save ministry" : "Add ministry"}
      </button>
      {ministry ? (
        <div className="border-t border-silver pt-3">
          <PlanSwitch kind="writesPlan" targetId={ministry.id} initial={ministry.writesPlan} preview={preview} />
        </div>
      ) : null}
    </div>
  );
}

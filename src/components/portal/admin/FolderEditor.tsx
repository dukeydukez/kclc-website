"use client";

import { useState } from "react";
import { createFolder, deleteFolder, updateFolder } from "@/lib/portal/admin/content-actions";
import type { FolderEntry, MinistryOption } from "@/lib/portal/admin/load";
import type { FolderVisibility } from "@/lib/portal/database.aliases";
import { SENSITIVE_COPY } from "@/lib/portal/files/sensitive";
import { FormMessage } from "../auth/fields";
import { ActionButton } from "./ActionButton";
import { Field } from "./Field";
import { INPUT, PRIMARY, SECONDARY, VISIBILITY_LABELS } from "./format";
import { PlanSwitch } from "./PlanSwitch";
import { useAdminRun } from "./useAdminRun";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

export function NewFolderForm({ ministries }: { ministries: MinistryOption[] }) {
  const { readOnly, firstName } = useViewAs();
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<FolderVisibility>("all");
  const [ministryId, setMinistryId] = useState("");
  const { result, pending, run } = useAdminRun();
  const save = () =>
    run(() => createFolder({ name, visibility, ministryId: ministryId || null }), () => setName(""));

  return (
    <div className="space-y-3">
      <FormMessage result={result} />
      <ReadOnlyNote firstName={firstName} className="" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Name" htmlFor="f-name">
          <input id="f-name" className={INPUT} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Who can see it" htmlFor="f-vis">
          <select id="f-vis" className={INPUT} value={visibility} onChange={(e) => setVisibility(e.target.value as FolderVisibility)}>
            {(Object.keys(VISIBILITY_LABELS) as FolderVisibility[]).map((v) => (
              <option key={v} value={v}>{VISIBILITY_LABELS[v]}</option>
            ))}
          </select>
        </Field>
        <Field label={visibility === "leadership" ? "Ministry (leadership folders are church-wide)" : "Ministry"} htmlFor="f-min">
          <select
            id="f-min"
            className={INPUT}
            value={visibility === "leadership" ? "" : ministryId}
            disabled={visibility === "leadership"}
            onChange={(e) => setMinistryId(e.target.value)}
          >
            <option value="">{visibility === "ministry" ? "Choose a ministry" : "Church-wide"}</option>
            {ministries.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </Field>
      </div>
      <button type="button" className={PRIMARY} disabled={pending || readOnly} onClick={save}>
        {pending ? "Please wait…" : "Add folder"}
      </button>
    </div>
  );
}

export function FolderRow({
  folder,
  ministryName,
  superAdmin = false,
  preview = false,
}: {
  folder: FolderEntry;
  ministryName: string;
  /** The Sensitive switch shows to super admins only, on ministry folders only. */
  superAdmin?: boolean;
  /** Dev preview only: nothing calls the server. */
  preview?: boolean;
}) {
  // A row has no room for its own note: the add form above carries it, and the buttons go dim.
  const { readOnly } = useViewAs();
  const [name, setName] = useState(folder.name);
  const [sortOrder, setSortOrder] = useState(String(folder.sortOrder));
  const [sensitiveOn, setSensitiveOn] = useState(folder.sensitive);
  const { result, pending, run } = useAdminRun();
  const sensitiveSwitch = superAdmin && folder.visibility === "ministry";
  const hintId = `sensitive-hint-${folder.id}`;
  return (
    <tr role="row" className="border-t border-silver align-top max-xl:block max-xl:py-3">
      <td role="cell" className="py-2 pr-3 max-xl:block max-xl:py-1 max-xl:pr-0">
        <label htmlFor={`fn-${folder.id}`} className="sr-only">Folder name</label>
        <input id={`fn-${folder.id}`} className={INPUT} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <FormMessage result={result} />
        {sensitiveSwitch ? (
          <p id={hintId} className="mt-2 max-w-[44ch] text-sm text-subtext">
            {sensitiveOn ? SENSITIVE_COPY.adminSwitchHint : SENSITIVE_COPY.adminSwitchHintOff}
          </p>
        ) : null}
      </td>
      {superAdmin ? (
        <td role="cell" className={`py-2 pr-3 max-xl:py-1 ${sensitiveSwitch ? "max-xl:block" : "max-xl:hidden"}`}>
          {sensitiveSwitch ? (
            <div className="flex items-center gap-3">
              <span className="font-semibold text-navy xl:hidden">{SENSITIVE_COPY.adminSwitchLabel}</span>
              <PlanSwitch
                kind="sensitive"
                targetId={folder.id}
                initial={folder.sensitive}
                onChange={setSensitiveOn}
                preview={preview}
                bare={{ name: SENSITIVE_COPY.adminSwitchName(folder.name), describedBy: hintId }}
              />
            </div>
          ) : null}
        </td>
      ) : null}
      <td role="cell" className="py-2 pr-3 text-sm max-xl:block max-xl:py-0.5">
        <span className="font-semibold text-navy xl:hidden">Who can see it: </span>
        {VISIBILITY_LABELS[folder.visibility]}
      </td>
      <td role="cell" className="py-2 pr-3 text-sm max-xl:block max-xl:py-0.5">
        <span className="font-semibold text-navy xl:hidden">Ministry: </span>
        {ministryName}
      </td>
      <td role="cell" className="py-2 pr-3 max-xl:block max-xl:py-1">
        <label htmlFor={`fo-${folder.id}`} className="sr-only">Order</label>
        <span aria-hidden="true" className="mb-1 block text-sm font-semibold text-navy xl:hidden">Order</span>
        <input id={`fo-${folder.id}`} type="number" min={0} max={9999} className={`${INPUT} w-20`} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
      </td>
      <td role="cell" className="space-x-2 py-2 max-xl:block">
        <button type="button" className={SECONDARY} disabled={pending || readOnly} onClick={() => (preview ? undefined : run(() => updateFolder({ id: folder.id, name, sortOrder })))}>
          Save
        </button>
        <ActionButton label="Delete" tone="danger" confirm={`Delete the ${folder.name} folder? It must be empty.`} action={() => deleteFolder(folder.id)} preview={preview} />
      </td>
    </tr>
  );
}

/** The folders table: one row each on a desktop, stacked cards up to 1280 so nothing scrolls sideways. */
export function FoldersTable({
  folders,
  ministries,
  superAdmin,
  preview = false,
}: {
  folders: FolderEntry[];
  ministries: MinistryOption[];
  superAdmin: boolean;
  preview?: boolean;
}) {
  return (
    // Explicit roles: stacked into cards the rows are display:block, which drops table semantics in some browsers.
    <table role="table" className="w-full text-left">
      <caption className="sr-only">Folders, who can see them and their order</caption>
      <thead role="rowgroup" className="text-xs uppercase tracking-wide text-burgundy sr-only xl:not-sr-only">
        <tr role="row">
          <th role="columnheader" scope="col" className="pb-2 pr-3">Name</th>
          {superAdmin ? <th role="columnheader" scope="col" className="pb-2 pr-3">{SENSITIVE_COPY.adminSwitchLabel}</th> : null}
          <th role="columnheader" scope="col" className="pb-2 pr-3">Who can see it</th>
          <th role="columnheader" scope="col" className="pb-2 pr-3">Ministry</th>
          <th role="columnheader" scope="col" className="pb-2 pr-3">Order</th>
          <th role="columnheader" scope="col" className="pb-2"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {folders.map((f) => (
          <FolderRow
            key={f.id}
            folder={f}
            superAdmin={superAdmin}
            preview={preview}
            ministryName={f.ministryId ? (ministries.find((m) => m.id === f.ministryId)?.name ?? "Archived ministry") : "Church-wide"}
          />
        ))}
      </tbody>
    </table>
  );
}

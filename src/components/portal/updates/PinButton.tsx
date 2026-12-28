"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { togglePin } from "@/lib/portal/updates/actions";
import { Button } from "../ui";
import { useViewAs } from "../view-as/ViewAsContext";

/** Pin or unpin an update. Shown only to leads of its ministry and admins; the server checks again. */
export function PinButton({ postId, title, pinned }: { postId: string; title: string; pinned: boolean }) {
  const { readOnly } = useViewAs();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    if (readOnly) return;
    setError(null);
    startTransition(async () => {
      const out = await togglePin(postId);
      if (out.ok) router.refresh();
      else setError(out.error);
    });
  }

  return (
    <>
      <Button variant="quiet" disabled={pending || readOnly} onClick={toggle} aria-label={`${pinned ? "Unpin" : "Pin"} “${title}”`}>
        {pinned ? "Unpin" : "Pin to top"}
      </Button>
      {error ? (
        <p role="alert" className="basis-full text-sm text-burgundy">
          {error}
        </p>
      ) : null}
    </>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteEvent } from "@/lib/portal/calendar/actions";
import type { ActionResult } from "@/lib/portal/auth/schema";
import { FormMessage } from "../auth/fields";
import { Button } from "../ui";

export function DeleteEventButton({ eventId, title }: { eventId: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  function remove() {
    if (!window.confirm(`Delete “${title}”? This removes every date in the series.`)) return;
    startTransition(async () => {
      const outcome = await deleteEvent(eventId);
      setResult(outcome);
      if (outcome.ok) router.push("/portal/calendar");
    });
  }

  return (
    <div>
      <FormMessage result={result} />
      <Button variant="quiet" disabled={pending} onClick={remove}>
        {pending ? "Please wait…" : "Delete event"}
      </Button>
    </div>
  );
}

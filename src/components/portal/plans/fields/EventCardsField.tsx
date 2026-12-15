"use client";

// Q61 as event cards: Patrick's 13 companion-form fields, with the Word form's
// responsible person and due date on each delivery row. Only the name and date
// are needed to submit; the rest are there for leads who know them.
import { useRef, useState } from "react";
import type { EventCard } from "@/lib/portal/plans/content";
import { EVENT_CARD_FIELDS } from "@/lib/portal/plans/questions";
import { SECONDARY } from "../../admin/format";
import { DateControl, LongControl, TextControl, fieldDomId } from "./controls";

export function EventCardsField({
  id,
  label,
  help,
  cards,
  onChange,
}: {
  id: string;
  label: string;
  help?: string;
  cards: readonly EventCard[];
  onChange: (cards: EventCard[]) => void;
}) {
  // Stable card keys, so removing a card never moves typed text onto its neighbour.
  const nextKey = useRef(cards.length);
  const [keys, setKeys] = useState(() => cards.map((_, i) => i));
  const cardKeys = keys.length === cards.length ? keys : cards.map((_, i) => i);

  const setCard = (index: number, patch: Partial<EventCard>) => onChange(cards.map((card, i) => (i === index ? { ...card, ...patch } : card)));
  const add = () => {
    setKeys([...cardKeys, nextKey.current++]);
    onChange([...cards, {}]);
  };
  const remove = (index: number) => {
    setKeys(cardKeys.filter((_, i) => i !== index));
    onChange(cards.filter((_, i) => i !== index));
  };

  return (
    <section aria-labelledby={`${id}-label`} className="flex flex-col gap-4">
      <div>
        <h3 id={`${id}-label`} className="text-sm font-semibold text-navy">
          {label}
        </h3>
        {help ? <p className="mt-1 max-w-[56ch] text-xs text-subtext">{help}</p> : null}
      </div>
      {cards.map((card, i) => (
        <fieldset key={cardKeys[i]} className="flex flex-col gap-4 rounded-md border border-silver/70 p-4">
          <legend className="px-1 text-sm font-semibold text-navy">Event {i + 1}</legend>
          {EVENT_CARD_FIELDS.map((f) => {
            const props = {
              id: fieldDomId(`${id}.${i}.${f.key}`),
              label: f.label,
              help: f.help,
              value: card[f.key],
              onChange: (v: string) => setCard(i, { [f.key]: v }),
            };
            if (f.kind === "long") return <LongControl key={f.key} {...props} />;
            if (f.kind === "date") return <DateControl key={f.key} {...props} />;
            return <TextControl key={f.key} {...props} />;
          })}
          <div>
            <button type="button" className={SECONDARY} onClick={() => remove(i)}>
              Remove event {i + 1}
            </button>
          </div>
        </fieldset>
      ))}
      <div>
        <button id={fieldDomId(id)} type="button" className={SECONDARY} onClick={add}>
          Add an event
        </button>
      </div>
    </section>
  );
}

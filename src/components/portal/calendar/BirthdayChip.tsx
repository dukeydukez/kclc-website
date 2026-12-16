import { Badge } from "../ui";

/** A small cake with one candle. Decorative: the words beside it carry the meaning. */
export function CakeMark({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="currentColor" className={`shrink-0 ${className}`}>
      <path d="M8 0.5c0.9 1 1.3 1.8 1.3 2.4a1.3 1.3 0 0 1-2.6 0c0-0.6 0.4-1.4 1.3-2.4Z" />
      <rect x="7.3" y="4.6" width="1.4" height="2.6" rx="0.4" />
      <path d="M3 8.2h10a1 1 0 0 1 1 1v1.1c-0.9 0.7-1.6 0.7-2.5 0s-1.6-0.7-2.5 0-1.6 0.7-2.5 0-1.6-0.7-2.5 0-1.6 0.7-2.5 0V9.2a1 1 0 0 1 1-1Z" />
      <path d="M2 11.9c1.2 0.6 2.1 0.5 3-0.1 0.8 0.6 1.7 0.6 2.5 0 0.8 0.6 1.7 0.6 2.5 0 0.9 0.6 1.8 0.7 3 0.1V15H2v-3.1Z" />
    </svg>
  );
}

/**
 * A staff birthday: plain text on a navy pill with a gold cake. Never a link,
 * since a birthday isn't an event and has no page.
 */
export function BirthdayChip({ title }: { title: string }) {
  return (
    <span data-birthday-chip className="inline-flex max-w-full">
      <Badge tone="navy">
        <CakeMark className="h-3.5 w-3.5 text-gold" />
        <span className="[overflow-wrap:anywhere]">{title}</span>
        {/* The cake and the key carry "birthday" for the eye; this carries it for a screen reader. */}
        <span className="sr-only">, birthday</span>
      </Badge>
    </span>
  );
}

/** The day's birthdays as a list of chips. */
export function BirthdayList({ titles }: { titles: readonly { key: string; title: string }[] }) {
  return (
    <ul aria-label="Birthdays" className="flex flex-wrap gap-2">
      {titles.map((b) => (
        <li key={b.key} className="max-w-full">
          <BirthdayChip title={b.title} />
        </li>
      ))}
    </ul>
  );
}

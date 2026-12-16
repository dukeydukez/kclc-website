/** The padlock used on every sensitive-folder surface. Decorative. */
export function LockMark({ className = "mt-0.5 h-4 w-4 shrink-0 text-gold" }: { className?: string }) {
  return (
    <svg aria-hidden="true" data-mark="lock" viewBox="0 0 24 24" className={className}>
      <path
        fill="currentColor"
        d="M12 2.5a4.75 4.75 0 0 0-4.75 4.75V10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5h-.75V7.25A4.75 4.75 0 0 0 12 2.5Zm-2.75 4.75a2.75 2.75 0 1 1 5.5 0V10h-5.5V7.25Z"
      />
    </svg>
  );
}

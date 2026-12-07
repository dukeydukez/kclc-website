import {
  SCRIPT_MAX_WORDS,
  SCRIPT_TARGET_WORDS,
  secondsForWords,
  wordCount,
} from "@/lib/announcements/schema";
import { Field, inputClass } from "./ui";

export default function ScriptField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const words = wordCount(value);
  const seconds = secondsForWords(words);
  const tone =
    words > SCRIPT_MAX_WORDS ? "text-burgundy" : words > SCRIPT_TARGET_WORDS ? "text-navy font-semibold" : "text-navy";
  const status =
    words === 0
      ? `Aim for about ${SCRIPT_TARGET_WORDS} words (45 seconds). ${SCRIPT_MAX_WORDS} words (60 seconds) is the limit.`
      : words > SCRIPT_MAX_WORDS
        ? `Too long. Cut it to ${SCRIPT_MAX_WORDS} words or fewer to submit.`
        : words > SCRIPT_TARGET_WORDS
          ? "Over 45 seconds. It'll work, but shorter lands better."
          : "Good length.";

  return (
    <Field id="script" label="Your script" error={error}>
      <textarea
        id="script"
        rows={7}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Write it the way you'd say it to a friend. Start with why it matters, then the one thing people should do."
        className={`${inputClass} resize-y`}
      />
      <p className={`mt-1.5 text-xs font-medium ${tone}`} aria-live="polite">
        {words} words · about {seconds} seconds · {status}
      </p>
    </Field>
  );
}

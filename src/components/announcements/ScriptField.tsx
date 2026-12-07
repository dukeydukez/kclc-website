import {
  SCRIPT_MAX_WORDS,
  SCRIPT_TARGET_WORDS,
  secondsForWords,
  wordCount,
} from "@/lib/announcements/schema";
import { Field, inputClass } from "./ui";

const TARGET_PCT = (SCRIPT_TARGET_WORDS / SCRIPT_MAX_WORDS) * 100;

export default function ScriptField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const words = wordCount(value);
  const seconds = secondsForWords(words);
  const over = words > SCRIPT_MAX_WORDS;
  const long = words > SCRIPT_TARGET_WORDS;
  const fill = Math.min(words / SCRIPT_MAX_WORDS, 1);
  const status =
    words === 0
      ? "Aim for 45 seconds. 60 is the limit."
      : over
        ? `Too long. Cut it to ${SCRIPT_MAX_WORDS} words or fewer to submit.`
        : long
          ? "Over 45 seconds. It’ll work, but shorter lands better."
          : "Good length.";

  return (
    <Field id="script" label="Your script" error={error}>
      <textarea
        id="script"
        rows={7}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Write it the way you’d say it to a friend. Start with why it matters, then the one thing people should do."
        className={`${inputClass} resize-y`}
      />
      <div className="mt-3" aria-hidden="true">
        <div className="relative h-2 overflow-hidden rounded-full bg-silver/40">
          <div
            className={`h-full origin-left transition-transform ${over ? "bg-burgundy" : long ? "bg-gold-dark" : "bg-navy"}`}
            style={{ transform: `scaleX(${fill})` }}
          />
          <span className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${TARGET_PCT}%` }} />
        </div>
        <div className="relative mt-1 h-4 text-[11px] text-subtext">
          <span className="absolute -translate-x-1/2" style={{ left: `${TARGET_PCT}%` }}>45 s</span>
          <span className="absolute right-0">60 s</span>
        </div>
      </div>
      <p className={`mt-1 text-xs ${over ? "font-semibold text-burgundy" : long ? "font-semibold text-navy" : "text-navy"}`} aria-live="polite">
        {words} words · about {seconds} seconds read aloud · {status}
      </p>
    </Field>
  );
}

const STEP = "pl-1 text-sm text-darktext marker:font-semibold marker:text-burgundy";

/** The iPhone "Add to Home Screen" steps. Alerts only work from the Home Screen app. */
export function AddToHomeScreenGuide() {
  return (
    <div>
      <p className="text-sm text-darktext">On iPhone, alerts need KCLC Staff added to your Home Screen.</p>
      <ol className="mt-3 list-decimal space-y-2 pl-6">
        <li className={STEP}>
          Tap the Share button{" "}
          {/* The icon and the word after it never split across lines; mr-1 spaces them. */}
          <span className="whitespace-nowrap">
            <ShareIcon />
            at
          </span>{" "}
          the bottom of Safari.
        </li>
        <li className={STEP}>Tap Add to Home Screen, then Add. If you see Open as Web App, leave it on.</li>
        <li className={STEP}>Open KCLC Staff from your Home Screen and sign in.</li>
      </ol>
      <p className="mt-3 text-sm text-darktext">Then tap Turn on alerts in the app.</p>
      <p className="mt-3 text-sm text-subtext">Alerts need iOS 16.4 or later (check in Settings &gt; General &gt; About).</p>
    </div>
  );
}

/** Safari's Share glyph: a box with an arrow out of the top. */
function ShareIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="mr-1 inline-block h-4 w-4 -translate-y-px align-middle text-navy"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3v12" />
      <path d="m8 7 4-4 4 4" />
      <path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" />
    </svg>
  );
}

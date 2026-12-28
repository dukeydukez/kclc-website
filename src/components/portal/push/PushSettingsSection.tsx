"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";
import { removePushDevice, sendTestPush, setPushPref } from "@/lib/portal/push/actions";
import type { PushContext } from "@/lib/portal/push/context";
import type { PushDevice as SavedDevice, PushPrefs, PushSettings } from "@/lib/portal/push/load";
import type { PushUserCategory } from "@/lib/portal/push/payload";
import { describeQuietHours } from "@/lib/portal/push/quiet-hours";
import { Badge, Button } from "../ui";
import { AddToHomeScreenGuide } from "./AddToHomeScreenGuide";
import { GENERIC_ERROR as GENERIC, LOST_BODY, QUIET_LINE, TEST_SENT as PREVIEW_TEST_SENT } from "./copy";
import { DeniedHelp } from "./DeniedHelp";
import { usePushDevice } from "./usePushDevice";
import { useViewAs } from "../view-as/ViewAsContext";


const SWITCHES: readonly { category: PushUserCategory; label: string; help?: string; superAdminOnly?: boolean }[] = [
  { category: "updates", label: "New updates and announcements" },
  { category: "forum_replies", label: "Replies in forum threads you’re in" },
  { category: "event_decisions", label: "Your event is approved or declined" },
  { category: "plan_reviews", label: "Comments and reviews on your ministry’s plan" },
  { category: "admin_signups", label: "A new staff sign-up is waiting", superAdminOnly: true },
  {
    category: "birthdays",
    label: "Staff birthdays",
    help: "Alerts you on the morning of a staff birthday. Names show in the portal, never on your lock screen.",
  },
];

const day = new Intl.DateTimeFormat("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Toronto" });
const formatDay = (iso: string) => day.format(new Date(iso));

function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="mb-4 rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
      {text}
    </p>
  );
}

function PrefSwitch({
  category,
  label,
  help,
  on,
  disabled,
  onToggle,
}: {
  category: PushUserCategory;
  label: string;
  help?: string;
  on: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const labelId = `push-pref-${category}`;
  const helpId = help ? `${labelId}-help` : undefined;
  return (
    <li className="flex items-center justify-between gap-4 py-2">
      <div>
        <p id={labelId} className="text-sm font-semibold text-navy">
          {label}
        </p>
        {help ? (
          <p id={helpId} className="mt-0.5 text-sm text-subtext">
            {help}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={labelId}
        aria-describedby={helpId}
        disabled={disabled}
        onClick={onToggle}
        className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-60"
      >
        <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-0.5 ${on ? "bg-navy" : "bg-line"}`}>
          <span
            className={`block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ease-standard motion-reduce:transition-none ${on ? "translate-x-5" : "translate-x-0"}`}
          />
        </span>
      </button>
    </li>
  );
}

function DeviceList({
  devices,
  thisDevice,
  disabled,
  onRemove,
}: {
  devices: SavedDevice[];
  thisDevice: string | null;
  disabled: boolean;
  onRemove: (id: string) => void;
}) {
  if (devices.length === 0) return null;
  return (
    <div className="mt-6">
      <h3 className="text-sm font-semibold uppercase tracking-eyebrow text-burgundy">Your devices</h3>
      <ul className="mt-2 divide-y divide-silver/60">
        {devices.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-navy">
                <span>{d.label}</span>
                {d.id === thisDevice ? <Badge tone="gold">This device</Badge> : null}
              </p>
              <p className="text-xs text-subtext">
                Added {formatDay(d.createdAt)} · Last used {formatDay(d.lastSeenAt)}
              </p>
            </div>
            <Button variant="quiet" disabled={disabled} onClick={() => onRemove(d.id)}>
              {`Remove ${d.label}`}
              <span className="sr-only">{`, added ${formatDay(d.createdAt)}`}</span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * My account > Alerts: every state from the spec's table. `preview` freezes a
 * state for the fixture pages: it never reads the browser or calls the server.
 */
function PushSettingsSectionBody({ settings, preview }: { settings: PushSettings; preview?: PushContext }) {
  const device = usePushDevice(settings.vapidKey, settings.enabled && !preview);
  const [prefs, setPrefs] = useState<PushPrefs>(settings.prefs);
  const router = useRouter();
  const [devices, setDevices] = useState<SavedDevice[]>(settings.devices);
  // A fresh server read (router.refresh() after turning on or off) replaces the list.
  const [seed, setSeed] = useState(settings.devices);
  if (seed !== settings.devices) {
    setSeed(settings.devices);
    setDevices(settings.devices);
  }
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState("");
  const [pending, startTransition] = useTransition();

  if (!settings.enabled) return null;
  const context = preview ?? device.context;
  const thisDevice = preview ? (settings.devices[0]?.id ?? null) : device.deviceId;
  const shownError = error ?? device.error;

  function toggle(category: PushUserCategory) {
    const on = !prefs[category];
    setPrefs((p) => ({ ...p, [category]: on }));
    setError(null);
    if (preview) return;
    startTransition(async () => {
      const result = await setPushPref({ category, on }).catch(() => ({ ok: false as const, error: GENERIC }));
      if (!result.ok) {
        setPrefs((p) => ({ ...p, [category]: !on }));
        setError(result.error);
      }
    });
  }

  function remove(id: string) {
    setError(null);
    if (preview) {
      setDevices((list) => list.filter((d) => d.id !== id));
      return;
    }
    startTransition(async () => {
      const result = await removePushDevice({ id }).catch(() => ({ ok: false as const, error: GENERIC }));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDevices((list) => list.filter((d) => d.id !== id));
      if (id === thisDevice) await device.dropHere();
    });
  }

  function test() {
    setError(null);
    setSent("");
    if (preview) {
      setSent(PREVIEW_TEST_SENT);
      return;
    }
    startTransition(async () => {
      const result = await sendTestPush().catch(() => ({ ok: false as const, error: GENERIC }));
      if (result.ok) setSent(result.message ?? PREVIEW_TEST_SENT);
      else setError(result.error);
    });
  }

  // After a change here, read the devices again so the new row and "This device" show at once.
  const turnOn = () => {
    if (preview) return;
    void device.turnOn().then((on) => {
      if (on) router.refresh();
    });
  };
  const turnOff = () => {
    if (preview) return;
    void device.turnOffHere().then(() => router.refresh());
  };
  const busy = pending || device.busy;

  if (context === null) return <p className="text-sm text-subtext">Checking this device…</p>;

  return (
    <div>
      <ErrorLine text={shownError} />
      {context === "ios-add-to-home-screen" ? <AddToHomeScreenGuide /> : null}
      {context === "ios-needs-update" ? (
        <p className="text-sm text-darktext">Alerts need iOS 16.4 or later. You’ll keep getting email.</p>
      ) : null}
      {context === "unsupported" ? <p className="text-sm text-darktext">This browser can’t show alerts.</p> : null}
      {context === "denied" ? <DeniedHelp ios={device.ios} /> : null}
      {context === "ready" || context === "lost" ? (
        <div>
          <p className="text-sm text-darktext">
            {context === "lost"
              ? LOST_BODY
              : "Get a buzz on this device when your event is decided, someone replies to you, or a new update goes out."}
          </p>
          <p className="mt-2 text-sm text-subtext">{QUIET_LINE}</p>
          <div className="mt-4">
            <Button onClick={turnOn} disabled={busy}>
              {context === "lost" ? "Turn alerts back on" : "Turn on alerts"}
            </Button>
          </div>
        </div>
      ) : null}
      {context === "subscribed" ? (
        <div>
          <p className="text-sm text-subtext">{describeQuietHours()}</p>
          <ul className="mt-3 divide-y divide-silver/60">
            {SWITCHES.filter((s) => !s.superAdminOnly || settings.isSuperAdmin).map((s) => (
              <PrefSwitch
                key={s.category}
                category={s.category}
                label={s.label}
                help={s.help}
                on={prefs[s.category]}
                disabled={busy}
                onToggle={() => toggle(s.category)}
              />
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={test} disabled={busy}>
              Send me a test
            </Button>
            <Button variant="quiet" onClick={turnOff} disabled={busy}>
              Turn off on this device
            </Button>
          </div>
          <p aria-live="polite" className="mt-2 min-h-5 text-sm text-subtext">
            {sent}
          </p>
          <DeviceList devices={devices} thisDevice={thisDevice} disabled={busy} onRemove={remove} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Never shown while viewing as someone: push_subscriptions and push_prefs stay on the signed-in admin, so these would be their own devices.
 */
export function PushSettingsSection(props: ComponentProps<typeof PushSettingsSectionBody>) {
  const { readOnly } = useViewAs();
  return readOnly ? null : <PushSettingsSectionBody {...props} />;
}

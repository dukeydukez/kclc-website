/** How to allow alerts again after saying no. iOS keeps the switch in Settings; other browsers in site settings. */
export function DeniedHelp({ ios }: { ios: boolean }) {
  return (
    <p className="text-sm text-darktext">
      {ios
        ? "Alerts are blocked for KCLC Staff. To allow them, open Settings > Notifications > KCLC Staff and turn on Allow Notifications."
        : "Alerts are blocked in this browser. To allow them, open this site’s settings (the icon beside the address), allow notifications, then refresh the page."}
    </p>
  );
}

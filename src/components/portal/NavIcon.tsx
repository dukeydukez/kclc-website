import type { NavKey } from "@/lib/portal/shell/nav";

// 24px line icons, drawn for the tab bar and sidebar. Decorative: labels carry the meaning.
export type IconName = NavKey | "more";

const PATHS: Record<IconName, string> = {
  home: "M3 10.5 12 3l9 7.5M5.5 8.5V21h13V8.5M10 21v-6h4v6",
  updates: "M4 5h16v11H8l-4 4V5Zm4 4h8m-8 3h5",
  calendar: "M4 6h16v15H4V6Zm0 4h16M8 3v5m8-5v5",
  files: "M3 6.5h6l2 2.5h10V19H3V6.5Z",
  forum: "M3.5 4h11.5v9H8l-4.5 3.5V4Zm14.5 4h2.5v11L17 16.5H9.5V15",
  plans: "M9 3.5h6v3H9v-3Zm-2.5 1.5H5V21h14V5h-1.5M8.5 12l2 2 4-4M8.5 17.5h7",
  directory: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9c0-3.3 2.7-6 6-6s6 2.7 6 6m1-15.5a3.5 3.5 0 0 1 0 6.9M18 14c1.9.8 3 2.9 3 6",
  admin: "M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6l-8-3Zm-3.5 9 2.5 2.5 4.5-5",
  changes: "M3.5 9.5h4L16 5v14l-8.5-4.5h-4v-5Zm4 5 1.3 4.5h2.7l-.9-3.7M19 9.5a3.8 3.8 0 0 1 0 5",
  more: "M4.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0Zm6 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0Zm6 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0Z",
};

export function NavIcon({ name, className = "h-6 w-6" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}

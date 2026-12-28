/** A full page load, so the layout re-reads who is signed in and whether a view is running. */
export function reloadPage(): void {
  window.location.reload();
}

/** A full load of another portal page, for the same reason: the layout must render again. */
export function goTo(href: string): void {
  window.location.assign(href);
}

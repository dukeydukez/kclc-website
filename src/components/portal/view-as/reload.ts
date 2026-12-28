/** A full page load, so the layout re-reads who is signed in and whether a view is running. */
export function reloadPage(): void {
  window.location.reload();
}

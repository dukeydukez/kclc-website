// Scroll-box helpers for the portal shell.

/** True while a box overflows and there is still content below its fold (1px of rounding allowed). */
export function hasMoreBelow({ scrollHeight, clientHeight, scrollTop }: { scrollHeight: number; clientHeight: number; scrollTop: number }): boolean {
  return scrollHeight - clientHeight - scrollTop > 1;
}

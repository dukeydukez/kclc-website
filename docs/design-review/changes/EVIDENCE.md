# What’s new in the portal (changes page): visual evidence pack

Built December 14, 2026 on branch `feat/portal-changelog`, for the Design Office review. Facts only: what was captured and what the machine checks found.

## Environment proof

`next dev --webpack -p 3057` (port 3057 was free first; 3000 to 3002 not in use, 3001 held by another process). Status codes from `curl`:

| Route | Status |
|---|---|
| /portal/preview/changes | 200 |
| /portal/preview/changes?state=empty | 200 |
| /portal/preview?unread=changes | 200 |
| /portal/preview?whatsnew=portal | 200 |
| /portal/changes (signed out) | 307 |

Server stopped after capture (port 3057 confirmed closed). Screenshots: Chrome via `playwright-core`, reduced motion on, Next dev badge hidden, 375, 768 and 1440 wide, full page unless named otherwise.

Reproduce: `BASE=http://localhost:3057 node scripts/design-review-changes.cjs` (rewrites `widow-check.json` and `contrast.json`).

## Preview switches

| Route | Shows |
|---|---|
| `/portal/preview/changes` | The page with every entry in `entries.ts` |
| `/portal/preview/changes?state=empty` | The page with no entries |
| `/portal/preview?unread=changes` | Home with the gold dot on What’s new only (new dev-only switch, same pattern as `?unread=1`, which also lights What’s new along with Updates, Calendar, Forum) |
| `/portal/preview?whatsnew=portal` | Home card with the Portal line |

## Screenshots (16 files)

| File | What it shows |
|---|---|
| `changes-populated-{375,768,1440}.png` | Changes page, full page |
| `changes-empty-{375,768,1440}.png` | Changes page, empty state |
| `home-whatsnew-portal-{375,768,1440}.png` | Home, "New since your last visit" with the Portal line |
| `nav-dot-changes-only-{375,768,1440}.png` | Viewport shot of Home with only the What’s new dot on. At 375 the dot shows on the More button (sheet closed) |
| `nav-dot-sidebar-navy-1440-crop.png` | The 1440 navy sidebar alone, What’s new last item with its dot |
| `nav-dot-more-sheet-white-375.png` | 375, More sheet open on white: What’s new row with its dot, and the dot on the More button |
| `icon-changes-real-size.png` | Sidebar crop at device scale 1: Directory, Admin, What’s new icons (20 px each) |
| `icon-changes-4x.png` | The same crop at device scale 4, same three icons |

The three icons in the crops are the changes icon and its two neighbours above it in the sidebar. Order top to bottom: Directory, Admin, What’s new.

## Contrast (computed from the live cascade, WCAG relative luminance)

| Item | Foreground | Surface | Ratio | Size |
|---|---|---|---|---|
| Entry body text | #555566 (subtext) | #ffffff (entry card) | 7.30:1 | 16 px |
| Entry title | #131537 (navy) | #ffffff | 17.65:1 | 16 px |
| Page h1 | #131537 | #f5f5f0 (page) | 16.13:1 | 30 px at 375, 36 px at 768 and 1440 |
| Date heading (h2) | #131537 | #f5f5f0 | 16.13:1 | 20 px |
| Eyebrow line above h1 | #6b2640 (burgundy) | #f5f5f0 | 9.72:1 | 12 px |
| Gold dot on navy sidebar | #e8b820 | #131537 | 9.50:1 | 8 px dot, ring #131537 |
| Gold-deep dot on white (More button, bottom bar) | #9a7a0e | #ffffff | 4.07:1 | 8 px dot, ring #ffffff |
| Gold-deep dot on white (More sheet row) | #9a7a0e | #ffffff | 4.07:1 | 8 px dot, ring #ffffff |

Full output per width and state in `contrast.json`.

## Stranded-word and overflow check

Same rules and code as the What’s new pack (`design-review-whats-new.cjs`, lifted verbatim): single-word lines in multi-line blocks, text past its box, hyphen breaks, page-level horizontal scroll, text past the viewport. Run on 3 screens x 3 widths = 9 runs.

Result: 1 flag.

| Screen | Width | Flag | Element | Text |
|---|---|---|---|---|
| changes-empty | 375 | last line: "live." | div.mt-1 | "Changes to the portal will be listed here as they go live." |

No flags on the h1, the date headings or any entry title. Heading line counts (from `widow-check.json` notes): the h1, every date heading and all ten entry titles render on one line at 375, 768 and 1440. No overflow, hyphen-break or horizontal-scroll flags at any width.

## Other facts

- The What’s new link is the last nav item. On the sidebar it follows Directory and Admin. On phones it sits in the More sheet (1 link, 1 dot in the sheet with only the changes flag on).
- Full-page shots of the fixed tab bar show it once, mid-image, where the viewport ended. Screenshot artefact, not layout.

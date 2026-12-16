You are the single fix implementer for the final review wave of the KCLC staff portal phone-alerts build (Next.js 16 + Supabase, web-push). Tasks 1-8 are built and individually reviewed; the whole-branch review, security review, Design Office and full checks produced the findings below. Fix all of them in this one pass.

Worktree (run everything here): /Users/dwayneholness/Corex-AI-System/10_Active_Clients/kclc/kclc-website-notifications, branch feat/portal-notifications, FIX_BASE 65d41f7.
Authority: spec docs/superpowers/specs/2026-12-16-portal-notifications-design.md; plan Global Constraints in docs/superpowers/plans/2026-12-16-portal-notifications.md (read that section). Evidence pack from Design Office: /private/tmp/claude-501/s/184248363267/scratchpad/alerts-design/ (evidence.md, strings.md, tools/capture.cjs, PNGs). Full-check evidence: .superpowers/sdd/2026-12-16-portal-notifications/task-9-step1-checks.md.

A. REGRESSION (do first, use systematic debugging, prove root cause before fixing). Dev-server log lines `unhandledRejection: SyntaxError: Unexpected end of JSON input` (stack only `at JSON.parse`) went from 0 at 3157b3a to 204 at HEAD during `E2E_PORT=3100 npx playwright test --project=overflow` (no Supabase env locally, so PortalEnvError lines appear too). src changes in that range are in dba869d (Task 7: on-mount server actions loadMyBadge, touchPushDevice, BadgeSync visibilitychange, PushDeviceCheck, SignOutButton reads, usePushDevice) and eb8c03a. Find which code path triggers it (e.g. a server action fired on mount and aborted by navigation, a fetch().json() on an empty body, a server action returning nothing); fix at the source so the count returns to 0 without hiding real errors; add a regression test if feasible. Report the count after the fix.

B. Code review minors:
 1. src/lib/portal/push/drain.ts rowOutcome: a row whose devices all return `config` goes dead after one attempt; map all-config to `retry` (with existing backoff, dead at 5). Test.
 2. public/portal-sw.js notificationclick: if `focus()` rejects, still navigate or fall back to `clients.openWindow(url)`: `open.focus().catch(() => undefined).then(() => open.navigate(url)).catch(() => self.clients.openWindow(url))`. Test in src/test/portal-sw.test.ts. Also add open-redirect cases to the it.each list: `/\evil.com`, `javascript:alert(1)`, `data:text/html,x`, `/portal/%2e%2e/x`, `/portal\..\..\x` — all must open `/portal`.
 3. RegisterWorker.tsx disabled branch: also call `navigator.clearAppBadge?.()` once, never throwing. Test.

C. Security review:
 1. LOW-1: save_push_subscription (supabase/migrations/20261224000100_portal_push_core.sql ~232-238; local-only migration, edit in place) — when the endpoint is held by another person and the keys don't match, return null without raising and leave their row alone; the action (src/lib/portal/push/actions.ts) shows the same result as success. Update PGlite tests (push-core) and the action test.
 2. LOW-3: per-user throttle on savePushSubscription keyed on auth.uid(), reusing the repo's existing throttle helper (find the allowAuthAttempt-style helper); sensible limit (e.g. 10 per hour); fail closed with a friendly message. Test.
 3. LOW-2: add one line to docs/security/SECURITY-PLAN.md accepting the seconds-wide window where a send already in flight completes after suspension (fixed wording only).

D. Status-bar badge rebuild (Design Office Mark head, REVISE Craft 2). In scripts/make-staff-icons.py build_badge: build from a FILLED shield silhouette (outer contour solid white) with the K and the sword blade knocked out as negative-space counters at least 2 px wide at 24 px (~8 px in the 96 master); fuse crown and pommel into one solid cap fused to the top, >= 3 px tall at 24 px (simplify the existing crown's three points to a solid block with two notches; no new drawing); threshold alpha (>128 -> 255 else 0) on pixel-grid masters at 24 and 48 px as well as 96; silhouette height ~92% of canvas with 1 px clear padding. Ship badge-96.png (and keep the worker's BADGE path). Regenerate; the other icons must stay byte-identical. Then update the badge sheet in the evidence folder: add a black-on-white row (RGB black, alpha unchanged), a 200% nearest-neighbour zoom of the 24 and 16 px renders, and a mock Android status-bar strip at true 24 px next to clock/battery glyphs on light and dark wallpaper.

E. Design Office screen standards:
 1. Lost state (home card and Account): body copy differs from ready — use: "Alerts stopped on this device. Turn them back on to keep hearing about your events and replies." Button stays "Turn alerts back on". Also make the home preview able to render the real lost state (add `?alerts=lost` or equivalent to the home preview fixtures).
 2. AddToHomeScreenGuide step 1: remove the stray space before the full stop after the Share icon; see F3 for the new wording; keep icon + following word in a nowrap span.
 3. Measure the switch off-state track and thumb against the white card; if either is below 3:1, darken the off track (~#6B6B80) or add a 1 px border. Record the measured ratios.
 4. Respect prefers-reduced-motion for the switch and card transitions (no transition-all; animate only transform/opacity).
 5. Visible focus ring on every switch, Remove control and "Turn off on this device" link; keyboard tab order logical.
 6. Device rows: Remove controls carry the device name in visible text ("Remove iPhone", "Remove Mac", using the existing device label) and have >= 8 px gap between adjacent 44 px targets; give destructive actions one consistent treatment (KCLC burgundy #692638 text is fine).

F. Design Office Idea head (card + guide):
 1. Home card (PushOptInCard.tsx ~68): add a second line in subtext grey: "Alerts stay quiet during Sunday service and overnight, and never show what was written."
 2. Lost body per E1.
 3. Guide step 1: "Tap the Share button [icon] at the bottom of Safari."
 4. Guide (~line 13): "Tap Add to Home Screen, then Add. If you see Open as Web App, leave it on."
 5. Guide (~line 16): "Alerts need iOS 16.4 or later (check in Settings > General > About)."
 6. Guide: after step 3 and above "Not now", add "Then tap Turn on alerts in the app."
 7. Title: "Get alerts on this device" everywhere (Mac and Windows can subscribe).
 Do NOT change the lock-screen wording table in src/lib/portal/push/payload.ts (Dwayne approved it).

G. Copy pass:
 1. public/portal-sw.js:5 fallback: "Open the app to see what’s new." written with the \u2019 escape.
 2. AddToHomeScreenGuide.tsx:7: "On iPhone, alerts need KCLC Staff added to your Home Screen."
 3. DeniedHelp.tsx:7: "reload the page" -> "refresh the page".
 4. actions.ts:14-23 and usePushDevice.ts:24: "That device couldn’t be saved. Try again." -> "We couldn’t save this device. Try again."

Constraints (from the plan): lock screens never show content; permission only from a tap (requestPermission stays the first await in turnOn); no console.log; Zod at boundaries; no transition-all; no default Tailwind blue; tap targets >= 44 px; KCLC colours navy #131430, gold #F1C22A, burgundy #692638; Canadian English, no em dashes, curly apostrophes in UI copy (repo apostrophes test); no edits under src/lib/portal/email/ or src/lib/portal/digest/; never read .env values; migrations stay local (no db push, no --remote).

Process: TDD for behaviour changes. After all fixes run: `npx tsc --noEmit`, `npm test`, `npm run lint` (must stay at the 29-problem baseline, no new problems), `npm run build`, and `E2E_PORT=3100 npx playwright test --project=overflow --project=push` (check `lsof -i :3100` first; stop only servers you start) and count the JSON lines in .next/dev/logs/next-development.log (delete it before the run). Then re-run the evidence capture: start the dev server with PORTAL_PREVIEW_FIXTURES=1 PORTAL_PUSH_ENABLED=true on a free port (check :3200), run /private/tmp/claude-501/s/184248363267/scratchpad/alerts-design/tools/capture.cjs (adapt for the real lost route and new badge sheet), overwrite the PNGs and machine-checks.json, stop the server. Commit in logical commits with the branch's author (`git log -1 --format='%an <%ae>'`), conventional messages, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push. Never dispatch subagents.

Write the full report to /Users/dwayneholness/Corex-AI-System/10_Active_Clients/kclc/kclc-website-notifications/.superpowers/sdd/2026-12-16-portal-notifications/task-9-fixwave-report.md, one section per letter with evidence. Reply only with: Status, commit SHAs, one-line test summary, JSON-line count after fix, switch contrast ratios, concerns.
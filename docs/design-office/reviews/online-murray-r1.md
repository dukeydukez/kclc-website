# Design Office review: portal "Online now" (Murray lens, round 1)

Reviewer: fresh Idea and Campaign head. Read-only. Evidence: `docs/design-review/online/EVIDENCE.md`, every PNG in that folder, `contrast.json`, `widow-check.json`. I also read `src/lib/portal/changes/entries.ts` and `src/components/portal/account/ShowOnlineSwitch.tsx` on `feat/portal-online-now` (fdae609) to check where the hook lands.

Adapting the lens: this is a utility feature, not a campaign. The touchpoint map is the four screens. "Ownable" means it reads as the KCLC portal and keeps KCLC's promise, not that it owns the category. "Surprise" means one move that's better than the default presence pattern. "Hook" is the What's new entry, and its payoff is the switch.

```
VERDICT: REVISE
SCORES: Idea 4/5  Ownable 3/5  Copy 3/5  Surprise 4/5  Craft 4/5
GATES: Insight [pass]  Idea-as-verb [fail]
       Ownable [pass]  Hook-with-payoff [pass]
DEFECTS:
1. EVIDENCE.md, Idea - "Admins see who's here, and every staff member holds the switch" is two ideas joined by "and", and it doesn't start with a verb. Rewrite as one: "Let every staff member choose whether admins can see they're here."
2. account-switch-on-*, help text - it promises "a green dot", but admins also see the person's face under Online now on Home. Change it to "Admins see you under Online now on Home and with a green dot in the Directory while the portal is open."
3. entries.ts, What's new href - "/portal/account" opens at the top, and at 375 the switch is below the fold. Change it to "/portal/account#online".
4. ShowOnlineSwitch.tsx - a successful save shows nothing. Every other choice on the page is confirmed by Save profile. After a successful save, set a polite live line: "Saved. Admins can see you're online." or "Saved. You're hidden from admins."
5. home-online-8-*, "+2" - plain text, a dead end (the same fault as "and 4 more" in What's new r1). Make it a link to /portal/directory?online=1.
6. directory-online-*, cards - with 60 staff, a 12 px dot is the only way to find who's online. Add an "Online now" filter, driven by ?online=1, and list online people first when it's on.
7. home-online-8-*, row - the viewer (Keisha) appears in her own row. The spec hides the row when nobody else is online. Exclude the viewer in the loader and re-render.
8. Branch - /portal/preview and /portal/preview/directory return 500, and the renders came from a patched scratch copy. Wrap OnlineContext.Provider in a client component in both pages and re-capture from the branch.
```

## Gate answers

- **Insight [pass]:** the opt-out chain goes three levels and ends in a human truth: an open tab at 9 pm can read as "should be working", and in a church workplace trust is built by choice. It isn't a product fact. The admin chain is thinner ("open portal is a proxy for reachable"), but the staff chain carries the gate.
- **Idea-as-verb [fail]:** it's two clauses joined by "and", led by a noun. The concept underneath is sound and singular: visibility by consent. This is a write-up fix (defect 1), not a return to concept.
- **Ownable [pass, adapted]:** a green presence dot belongs to every chat app. I accept it as the familiar anchor, and the new `--color-online` token is justified by that convention. Cover the logo and the screens still read as KCLC: Georgia display, the burgundy eyebrow, the navy, gold and burgundy placeholder faces. The KCLC promise lives in the help line, and defect 2 makes that line incomplete. That's why Ownable scores 3.
- **Hook-with-payoff [pass]:** "New in the portal: Choose whether you show as online" works on nerve and curiosity, and it pays off at the Account switch. Defects 3 and 4 make the payoff hard to reach and silent; fix both.

Surprise is 4 because two choices beat the Slack default: only admins can see presence, and the Home row disappears when it's empty, with no hollow empty state. Craft is 4: the 2 px white ring holds on every placeholder, the switch passes contrast in both states (17.65:1 on, 4.05:1 off), targets are 44 px, focus rings are visible and nothing overflows. Copy is 3 because of defect 2. Fix 1 to 8, then re-run home-online-8 and directory-online at 375 and 1440, and switch-on/off closeups with the saved line showing.

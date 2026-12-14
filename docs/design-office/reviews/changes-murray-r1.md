# Design Office, Idea and Campaign head (Murray lens), round 1
Piece: KCLC staff portal "What’s new in the portal" (page, nav link and dot, Home card Portal row). Branch feat/portal-changelog, HEAD 77ffcb9.

```
VERDICT: REVISE
SCORES: Idea 4/5  Ownable 4/5  Copy 3/5  Surprise 3/5  Craft 4/5
GATES: Insight [pass]  Idea-as-verb [pass]
       Ownable [pass]  Hook-with-payoff [pass, thin]
DEFECTS:
1. ChangesScreen.tsx ASK_LINE - "If we build it, you’ll see it here." The "if" hedges, and it feeds the exact fear the insight names (asks vanish). - Change to "Tell us what would make the portal easier. When we build it, it shows up here."
2. changes-populated-1440.png - the ask line sits on its own row under the header, left-aligned, far from the button on the right, so the hook and its action read as two things. - Move the ASK_LINE <p> into the header, directly under the "Ask for a feature" button in the same column (max-w-xs), and drop the standalone mb-8 paragraph.
3. entries.ts / ChangesScreen.tsx - the page never shows "you asked, it’s here"; the hook pays off only as generic release notes. Surprise stays at 3. - Add an optional `asked: true` to PortalChange, set it only on entries that began as a staff request (fact-checked, no names, respects the no-credit ruling), and render a small burgundy eyebrow "You asked" above those titles.
4. changes-*-375.png - eyebrow "Staff portal" repeats the masthead "STAFF PORTAL" 40 px above it. - Change the eyebrow to "Portal updates".
5. entries.ts - two titles are labels, the rest are verb-led benefits. - "Beta badge" to "A Beta badge beside the portal name"; "Follow Kingsway links" to "Follow Kingsway from the sidebar".
6. WhatsNew.tsx Portal row (home-whatsnew-portal-375.png) - eyebrow "Portal" plus an imperative title ("Search the whole portal") reads as a command, sitting right above the search box. - Change the eyebrow text to "New in the portal".
7. changes-empty-375.png - "live." stranded. - Add text-pretty to the EmptyState body, or shorten to "New portal features will be listed here."
8. ChangesScreen.tsx sr-only label - " : {entry.title}" has a space before the colon. - Change to ": {entry.title}".
```

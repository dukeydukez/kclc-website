# Portal alerts: Design Office record

**Design Office: SHIP, December 16, 2026.** Pieces: the home opt-in card, the Alerts section on My account, the Add to Home Screen guide, and the badge mark (`public/badge-96.png`, an exact 4x copy of a 24 px grid master).

- Heads: Peters (badge, round 3, 4/4/4/4/4) and Murray (card, guide and copy re-check). Standards: canon and screen-motion passed. behuman: pass.
- Accepted: the 16 px badge greys slightly; Android draws it at 24 dp.
- Follow-ups: Core Web Vitals; reduced motion and the badge on a real Android phone (render 36 px hdpi once, ship a 72 px drawable if the K leg greys); Dwayne's real-phone test.

Evidence (renders at 390 and 1440 px, badge sheets, machine checks, strings) is in [`portal-alerts/`](portal-alerts/). The stamp is in the KCLC project ledger.

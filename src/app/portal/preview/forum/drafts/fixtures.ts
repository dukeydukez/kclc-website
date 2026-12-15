// Fixtures for the dev-only Word This Week previews: the review page and its
// three emails. The post is the real December 13, 2026 portal post, word for
// word except that its apostrophes and quotes are curly and its verse ranges
// spelled out ("Isaiah 60, verses 1 to 3"), as portal copy requires, so the
// review page is judged on the length and shape of a real week. The flags quote
// the post itself; the flags, the summary, who decided and the failure reason
// are invented.
import type { WordDraftView } from "@/lib/portal/word-drafts/load";
import type { WordDraftNotice } from "@/lib/portal/word-drafts/email";
import type { DraftFlag } from "@/lib/portal/word-drafts/schema";

export type DraftPreviewState = "waiting" | "flags" | "posted" | "skipped";

export const DRAFT_STATES: readonly DraftPreviewState[] = ["waiting", "flags", "posted", "skipped"];

const DRAFT_ID = "00000000-0000-4000-8000-000000000801";
const THREAD_ID = "00000000-0000-4000-8000-000000000802";

export const PREVIEW_SITE_URL = "https://kclcministries.org";

export const WORD_TITLE = "The Word This Week: Illuminate (December 13, 2026)";

export const WORD_FLAGS: readonly DraftFlag[] = [
  {
    text: "Check the spelling of a name heard in the sermon: “Pastor Dennis” (last week’s preacher) came from the transcript.",
    quote: "Respond: Pastor Dennis, last week",
  },
  {
    text: "Confirm the scripture matches the KJV wording: Isaiah 60, verses 1 to 3, and Matthew 5:15.",
    quote: "Arise, shine; for thy light is come",
  },
];

export const WORD_BODY = `**Pastor Richard J. Brown | Sunday, December 13, 2026**
Series: RISE (week 2 of 4). [Watch the service on YouTube](https://www.youtube.com/watch?v=rSlsc4bW2G0). The message starts at 1:05:05.

**THE SERIES: RISE**
- **R**espond: Pastor Dennis, last week
- **I**lluminate: this week
- **S**ee: next week
- **E**nter: week four

**Isaiah 60, verses 1 to 3 (KJV)**
*Arise, shine; for thy light is come, and the glory of the LORD is risen upon thee. For, behold, the darkness shall cover the earth, and gross darkness the people: but the LORD shall arise upon thee, and his glory shall be seen upon thee. And the Gentiles shall come to thy light, and kings to the brightness of thy rising.*

**Matthew 5:15 (KJV)**
*Neither do men light a candle, and put it under a bushel, but on a candlestick; and it giveth light unto all that are in the house.*

**1. RECAP: YOU CAN’T ENTER A NEW SEASON IN AN OLD POSTURE**
- If you want something new, you have to do something new.
- This means moving from passive to participating, from complacency to consecration, and from spiritual inactivity to prophetic alignment.
- **Consecrate means to clean, and you always clean in preparation.** He compared it to West Indian homes at Christmas: the good dishes come out and everything gets cleaned and painted because guests are coming. Consecration gets you ready for something new.
- The Consecration Fast starts **Monday, January 4, 2027**.

**2. THE SUMMONS HAS TWO PARTS: ARISE AND SHINE**
- **Arise** is about your posture. **Shine** is about your purpose.
- Arising is how we respond to the summons. Shining is the responsibility that comes after it.
- *“Elevation without manifestation is an incomplete response to the summons of God.”*
- You can change your position and still miss your purpose. You can be standing and still not shining.
- God didn’t only bring you out of something. He brought you out so he could bring you into something.
- **Now that you’re up, light up.**

**3. WHAT THE BIBLE TEACHES ABOUT LIGHT**
From Genesis to Revelation, light shows God’s nature (God is light), his revelation (thy word is a lamp and a light), his holiness and his redeeming work.
- **Genesis 1, verses 2 to 3.** The first thing God said in scripture didn’t explain the darkness. It declared light: *Let there be light.* Before God dealt with the disorder, he brought in light.
- God made light **before** he made the sun. *“God does not need what he creates to accomplish what he commands.”*
- *“Never confuse the instrument with the source.”* You may not have the money or the resources, but if you have God, you have everything you need.
- **2 Corinthians 4:6.** The same God who spoke light into creation speaks light into the human heart through Jesus Christ.
- **Salvation is not behaviour modification. It’s divine transformation.**

The four stages of light:
- **Creation** shows the *power* of his light: light came into existence.
- **Incarnation** shows the *person* of his light: light came into the world.
- **Regeneration (salvation)** shows the *penetration* of his light: light came into our hearts.
- **Consummation** shows the *permanence* of his light: light will reign forever.

**You have been illuminated to illuminate.**

**4. HE IS THE SOURCE. WE ARE THE VESSELS.**
- **John 8:12:** “I am the light of the world.” **Matthew 5:14:** “Ye are the light of the world.” Jesus isn’t contradicting himself. He’s showing what happens when we’re in relationship with him.
- He is the light and we carry it. He has the glory and we reflect it.
- **The moon** makes no light of its own. It reflects the sun. *“Just as the moon cannot shine without the sun, the believer cannot shine without the Son.”*
- You don’t have to manufacture light. You just stay connected to the source.
- **Moses (Exodus 34:29):** his face shone and he didn’t even know it. That glow came from being close to God’s presence.
- *“The glory is his, but the responsibility to shine is ours.”*

**5. ESTABLISHMENT (2026) LEADS TO MANIFESTATION (2027)**
- Establishment is the **root**. Manifestation is the **fruit**. No root, no fruit.
- Before God gives you influence, he builds your **character**.
- Before he increases your responsibility, he increases your **capacity**. A full cup has no room. You have to pour yourself out so God can pour himself in.
- Before he reveals you in public, he prepares you in private. **Don’t despise the season when nobody sees you.** God does his best work in secret.
- *“It’s not about making you a mini star. It’s about making you a minister.”* The goal isn’t for people to see how great you are. It’s for them to see how great your God is.

**THREE REALITIES IN ISAIAH 60**
1. The reality of darkness is the **context** of manifestation.
2. The revelation of glory is the **distinction** of manifestation. *(next week)*
3. The result of illumination is the **impact** of manifestation. *(next week)*

**POINT 1: THE REALITY OF DARKNESS**
- In Isaiah 60, God doesn’t remove the darkness before he tells Zion to shine. **Darkness and glory are there at the same time.**
- God doesn’t need good conditions to show his glory, whether in Toronto or anywhere else in the world.
- **Two Hebrew words:** *choshek* means darkness. *Araphel* means gross, thick, heavy darkness. It’s not just dark now. It’s heavy.
- The problem isn’t only the darkness around us. It’s the darkness inside us.
- *“More information but less discernment. More connectivity but less community. We’ve learned how to light up our cities, but we’re struggling to light up our souls.”*
- **“Darkness does not need another description. Darkness needs a demonstration of light.”**
- *“God did not call us to be commentators of darkness. He called us to be carriers of light.”*
- **Goshen (Exodus 10:23):** Egypt was in darkness, but God’s people had light where they lived. It was the same region and the same crisis, but they had a different experience. The condition of the world does not determine what you experience as a believer.
- **John 1:5:** “the darkness comprehended it not.” The Greek word *katalambanō* means to seize, grasp or overcome. Darkness may be all around you, but it can’t seize you, your children, your joy or your peace.
- *“Don’t allow the darkness around you to make you doubt the glory that’s upon you.”*
- **Stop waiting for the darkness to disappear before you start your assignment.** A lamp is never more appreciated than when the lights go out.
- The question isn’t “Lord, why am I here?” It’s “Lord, how do you want me to shine here?”
- *“The darkness is not your excuse. The darkness is the context of your assignment.”*

When you open the door between a lit hallway and a dark room, the light steps in. Light doesn’t run from darkness. Darkness runs from light. Turn on more light and even the shadows disappear, and a shadow can’t hurt you.

*“Step into Rexdale. Step into Jane and Finch. Step into Scarborough. Step into every suburb. Let your light shine.”*

**TAKE IT INTO THE WEEK**
1. Where has God placed you that feels dark right now, at work, at home or in your neighbourhood? What would shining there look like this week?
2. What did God establish in you in 2026 that’s ready to show in 2027?
3. Who are you bringing to **Christmas Sunday, December 20**?

**Next week:** Pastor Brown finishes Illuminate (the revelation of glory and the result of illumination) at our Christmas Sunday service. Don’t come alone.`;

const BASE: WordDraftView = {
  id: DRAFT_ID,
  serviceDate: "December 13, 2026",
  preacher: "Pastor Richard J. Brown",
  videoUrl: "https://www.youtube.com/watch?v=rSlsc4bW2G0",
  title: WORD_TITLE,
  body: WORD_BODY,
  flags: [],
  status: "draft",
  threadId: null,
  decided: null,
};

const DECIDED_AT = "December 14 at 10:12 AM";

/** The draft as the review page gets it, in one of the four states. */
export function previewWordDraft(state: DraftPreviewState): WordDraftView {
  switch (state) {
    case "flags":
      return { ...BASE, flags: [...WORD_FLAGS] };
    case "posted":
      return { ...BASE, status: "posted", threadId: THREAD_ID, decided: { at: DECIDED_AT, by: "you" } };
    case "skipped":
      return { ...BASE, status: "skipped", decided: { at: DECIDED_AT, by: "Elena Rossiter" } };
    default:
      return BASE;
  }
}

/** What the draft door hands the two draft emails. */
export const WORD_NOTICE: WordDraftNotice = {
  id: DRAFT_ID,
  title: WORD_TITLE,
  summary:
    "Pastor Brown continued the RISE series with Illuminate, from Isaiah 60, verses 1 to 3: “Now that you’re up, light up.” The post covers the four stages of light, Establishment leading to Manifestation, and three questions to take into the week.",
  flags: WORD_FLAGS,
  preacher: "Pastor Richard J. Brown",
  serviceDate: "2026-12-13",
};

/** What the draft door hands the failure email. */
export const WORD_FAILURE = {
  serviceDate: "2026-12-13",
  reason: "The service video had no captions yet, so there was no transcript to draft from.",
};

// The forum's fixed reactions and hand skin tones. Must match the checks in
// 20261217000100_portal_forum_reactions.sql. Pure, so client and server share it.
import { z } from "zod";

export const REACTIONS = [
  { emoji: "❤️", name: "heart", hand: false },
  { emoji: "\u{1F64F}", name: "praying hands", hand: true },
  { emoji: "\u{1F44D}", name: "thumbs up", hand: true },
  { emoji: "\u{1F64C}", name: "raised hands", hand: true },
  { emoji: "\u{1F602}", name: "laughing", hand: false },
] as const;

export type ReactionEmoji = (typeof REACTIONS)[number]["emoji"];

/** Default yellow, then the five Unicode skin tone modifiers (U+1F3FB..U+1F3FF). */
export const HAND_TONES = [
  { name: "Default", tone: null },
  { name: "Light", tone: "\u{1F3FB}" },
  { name: "Medium-light", tone: "\u{1F3FC}" },
  { name: "Medium", tone: "\u{1F3FD}" },
  { name: "Medium-dark", tone: "\u{1F3FE}" },
  { name: "Dark", tone: "\u{1F3FF}" },
] as const;

export type SkinTone = Exclude<(typeof HAND_TONES)[number]["tone"], null>;
export const SKIN_TONES = HAND_TONES.flatMap((t) => (t.tone ? [t.tone] : [])) as SkinTone[];

const HANDS: ReadonlySet<string> = new Set(REACTIONS.filter((r) => r.hand).map((r) => r.emoji));

export const isHand = (emoji: string) => HANDS.has(emoji);

/** The emoji as shown: hands take the tone, heart and laughing never do. */
export function withTone(emoji: string, tone: SkinTone | null): string {
  return tone && isHand(emoji) ? `${emoji}${tone}` : emoji;
}

export type ReactionSummary = { emoji: ReactionEmoji; name: string; hand: boolean; count: number; mine: boolean };
export type ReactionRow = { emoji: string; skin_tone: string | null; user_id: string };

/** All five, in order, counted by base emoji (every tone of a hand counts together). */
export function summarize(rows: readonly ReactionRow[], viewer: string): ReactionSummary[] {
  return REACTIONS.map((r) => {
    const matching = rows.filter((row) => row.emoji === r.emoji);
    return { emoji: r.emoji, name: r.name, hand: r.hand, count: matching.length, mine: matching.some((row) => row.user_id === viewer) };
  });
}

const EMOJI = REACTIONS.map((r) => r.emoji) as [ReactionEmoji, ...ReactionEmoji[]];

export const reactionInputSchema = z
  .object({
    threadId: z.uuid(),
    replyId: z.uuid().optional(),
    emoji: z.enum(EMOJI),
    skinTone: z.enum(SKIN_TONES as [SkinTone, ...SkinTone[]]).nullable(),
    on: z.boolean(),
  })
  .refine((v) => v.skinTone === null || isHand(v.emoji), { message: "Only hands take a skin tone." });

export type ReactionInput = z.infer<typeof reactionInputSchema>;

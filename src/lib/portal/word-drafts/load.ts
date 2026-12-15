import "server-only";

// Reads for The Word This Week review page and the Forum's drafts link, made
// as the signed-in person through the session client. RLS shows drafts only to
// an admin at aal2; the same check runs here first so nobody else ever
// queries. Fails closed: any problem reads as no draft.
import { z } from "zod";
import { type ForumCaller, forumCaller } from "../forum/session";
import { logPortalFailure } from "../log";
import { formatServiceDate } from "./email";
import { type DraftFlag, normalizeFlags } from "./schema";

export type WordDraftStatus = "draft" | "posted" | "skipped";

export type WordDraftView = {
  id: string;
  /** "December 13, 2026". */
  serviceDate: string;
  preacher: string | null;
  /** An https link, or null. */
  videoUrl: string | null;
  title: string;
  body: string;
  flags: DraftFlag[];
  status: WordDraftStatus;
  threadId: string | null;
  /** When a posted or skipped draft was decided ("December 14 at 10:12 AM", Toronto), and by "you" or a name (null when unreadable). */
  decided: { at: string; by: string | null } | null;
};

/** `latestId`: the newest waiting draft, or null when none wait. */
export type WaitingDrafts = { count: number; latestId: string | null };

type DraftRow = {
  id: string;
  service_date: string;
  title: string;
  body: string;
  flags: unknown;
  video_url: string | null;
  preacher: string | null;
  status: string;
  thread_id: string | null;
  decided_at?: string | null;
  decided_by?: string | null;
  /** The decider's profile, when RLS lets the viewer read it (approved profiles). */
  decider?: { full_name: string | null } | null;
};

const COLUMNS =
  "id, service_date, title, body, flags, video_url, preacher, status, thread_id, decided_at, decided_by, decider:profiles!word_drafts_decided_by_fkey(full_name)";
const NONE: WaitingDrafts = { count: 0, latestId: null };
const status = z.enum(["draft", "posted", "skipped"]);

/** The caller when they may review drafts: an admin at aal2. */
async function reviewer(): Promise<ForumCaller | null> {
  const caller = await forumCaller();
  return caller && caller.admin && caller.aal2 ? caller : null;
}

function httpsOnly(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", month: "long", day: "numeric" });
const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", hour: "numeric", minute: "2-digit" });

function decided(row: DraftRow, viewer: string): WordDraftView["decided"] {
  const at = row.decided_at ? new Date(row.decided_at) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  const by = row.decided_by && row.decided_by === viewer ? "you" : row.decider?.full_name?.trim() || null;
  return { at: `${DAY.format(at)} at ${TIME.format(at)}`, by };
}

function view(row: DraftRow, viewer: string): WordDraftView | null {
  const parsed = status.safeParse(row.status);
  if (!parsed.success) return null;
  return {
    id: row.id,
    serviceDate: formatServiceDate(row.service_date),
    preacher: row.preacher,
    videoUrl: httpsOnly(row.video_url),
    title: row.title,
    body: row.body,
    flags: normalizeFlags(row.flags),
    status: parsed.data,
    threadId: row.thread_id,
    decided: decided(row, viewer),
  };
}

/** One draft, or null unless the caller is an admin at aal2 and the draft exists. */
export async function loadWordDraft(id: string): Promise<WordDraftView | null> {
  if (!z.uuid().safeParse(id).success) return null;
  try {
    const caller = await reviewer();
    if (!caller) return null;
    const { data, error } = await caller.supabase.from("word_drafts").select(COLUMNS).eq("id", id).maybeSingle();
    if (error) {
      logPortalFailure("word draft load", error);
      return null;
    }
    return data ? view(data as unknown as DraftRow, caller.uid) : null;
  } catch (err) {
    logPortalFailure("word draft load", err);
    return null;
  }
}

/** How many drafts wait for a decision, and the newest one. Zero for anyone but an admin at aal2. */
export async function waitingWordDrafts(): Promise<WaitingDrafts> {
  try {
    const caller = await reviewer();
    if (!caller) return NONE;
    const { data, count, error } = await caller.supabase
      .from("word_drafts")
      .select("id", { count: "exact" })
      .eq("status", "draft")
      .order("service_date", { ascending: false })
      .limit(1);
    if (error) {
      logPortalFailure("waiting word drafts", error);
      return NONE;
    }
    const latestId = data?.[0]?.id ?? null;
    return latestId && count ? { count, latestId } : NONE;
  } catch (err) {
    logPortalFailure("waiting word drafts", err);
    return NONE;
  }
}

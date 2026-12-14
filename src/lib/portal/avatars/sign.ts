import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { AVATAR_BUCKET } from "./paths";

/** Signed read links for pictures last an hour. */
export const AVATAR_URL_SECONDS = 3600;

/**
 * A read link for one picture, signed as the caller so the storage policies
 * decide, or null when there's no picture or storage refuses. Never throws.
 */
export async function signAvatarUrl(supabase: SupabaseClient<Database>, path: string | null): Promise<string | null> {
  if (!path) return null;
  try {
    const { data, error } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrl(path, AVATAR_URL_SECONDS);
    return error || !data ? null : data.signedUrl;
  } catch {
    return null;
  }
}

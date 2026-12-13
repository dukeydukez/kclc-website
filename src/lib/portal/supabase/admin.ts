import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { portalEnv } from "../env";

/** Service-role client. Bypasses RLS: server-only, never expose to the browser. */
export function createPortalAdminClient(): SupabaseClient<Database> {
  const { supabaseUrl, secretKey } = portalEnv();
  if (!secretKey) {
    throw new Error(
      "SUPABASE_SECRET_KEY is not set. The portal admin client needs it for admin tasks.",
    );
  }
  return createClient<Database>(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

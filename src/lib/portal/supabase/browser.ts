import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { portalPublicEnv } from "../env";

export function createPortalBrowserClient(): SupabaseClient<Database> {
  const { supabaseUrl, publishableKey } = portalPublicEnv();
  return createBrowserClient<Database>(supabaseUrl, publishableKey);
}

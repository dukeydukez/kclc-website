import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";

/**
 * The caller's own "Show me as online" switch, through portal.my_show_online(): the column
 * itself isn't selectable, so nobody can list who opted out. Null when the caller has no
 * profile row. Throws the PostgREST error so each caller decides how to fail.
 */
export async function readOwnShowOnline(supabase: SupabaseClient<Database>): Promise<boolean | null> {
  const { data, error } = await supabase.schema("portal").rpc("my_show_online");
  if (error) throw error;
  return typeof data === "boolean" ? data : null;
}

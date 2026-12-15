import "server-only";
import { bearerMatches } from "../cron-auth";
import { wordDraftSecret } from "../env";

export { WORD_DRAFTS_ROUTE, WORD_DRAFTS_REMIND_ROUTE } from "../access";

/** The Mac job's `Authorization: Bearer <WORD_DRAFT_SECRET>`. Unset or too-short secret: always false. */
export function isWordDraftAuthorized(request: Request): boolean {
  return bearerMatches(request, wordDraftSecret());
}

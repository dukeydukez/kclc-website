// Hand-maintained. Derived from the generated types in database.types.ts, so a
// regenerate keeps these in step. Import enums and aliases from here; import
// Database itself from database.types.
import type { Database } from "./database.types";

export type { Json, Tables, TablesInsert, TablesUpdate, Enums } from "./database.types";

type Enum<T extends keyof Database["public"]["Enums"]> = Database["public"]["Enums"][T];

export type AccountStatus = Enum<"account_status">;
export type ChurchRole = Enum<"church_role">;
export type MinistryRole = Enum<"ministry_role">;
export type ManifestPriority = Enum<"manifest_priority">;
export type FolderVisibility = Enum<"folder_visibility">;
export type EventStatus = Enum<"event_status">;
export type EventVisibility = Enum<"event_visibility">;
export type EventRecurrence = Enum<"event_recurrence">;
export type SupportTeam = Enum<"support_team">;
export type ForumCategory = Enum<"forum_category">;
export type PlanStatus = Enum<"plan_status">;
export type PlanReviewState = Enum<"plan_review_state">;
export type PlanCommentKind = Enum<"plan_comment_kind">;

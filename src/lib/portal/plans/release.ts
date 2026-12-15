// Whether staff are invited to write their 2027 plan in the portal yet.
//
// Opened to staff by Dwayne on December 15, 2026, once the ministry list matched
// Patrick’s 12 groups (docs/portal/data-changes/2026-12-15-ministry-list.sql).
// Ruling 39 (Dwayne, December 14, 2026): Patrick's Word-and-email process stays
// for now and admins enter the forms into the portal. Until switch-over, the
// Plans tab shows only to leadership, plan approvers and admins, the Home
// "2027 plan" card stays hidden, and the "Write your 2027 plan" entry stays off
// What's new. Flip this to true only with Dwayne's approval, in the same commit
// that sets that CHANGES entry's `at` to the time it goes live.
export const PLANS_OPEN_TO_STAFF = true;

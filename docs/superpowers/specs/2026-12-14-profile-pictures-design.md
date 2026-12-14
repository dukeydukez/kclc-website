# Profile pictures: design

December 14, 2026. Status: draft for Dwayne's approval.

## Intent
Staff can put faces to names. KCLC has about 60 staff across many ministries, and plenty of them know each other only by name. A face in the directory, and next to forum posts, makes the portal feel like the church it serves.

## Goals
- Each approved staff member can add, change or remove their own picture.
- Admins can add or remove a picture for anyone. That lets the media team upload headshots for people who never get round to it.
- Faces show where people go to recognize someone: the directory first, then the forum, then the admin lists.
- Anyone without a picture still gets a neat initials circle, so every list lines up.
- It's ready for the Dec 28 pilot.

## Non-goals
- No pictures on the public site (`/events`) or in the digest email.
- No required picture, and no nagging to add one.
- No picture history or gallery.

## Anti-goals (a failure even if it works)
- A photo leaking outside approved staff.
- A phone photo carrying the person's home GPS location.
- Faces of children in the portal. The access policy already bans children's photos.

## Approaches considered
| | Approach | Trade-off | Picked? |
|---|---|---|---|
| A | Each person uploads their own picture and crops it in the browser, which resizes it to 512 px and strips location data | Some browser work, but it works on the Free plan | **Yes, plus an admin upload** |
| B | Admins or the media team upload everyone | Consistent look and no moderation, but someone has to collect 60 photos before Dec 28, and staff can't update their own | No |
| C | Like A, with Supabase resizing on its servers | Image resizing is a Pro-plan feature, and the pilot runs on Free | No, for now |

Dwayne picked A plus the admin upload (December 14, 2026).

## What gets built
**The person's own picture (My account)**
- Pick a photo, drag and zoom a square crop, then save. Accepted inputs are JPEG, PNG and WebP, up to 10 MB. HEIC from iPhones usually arrives as JPEG through the photo picker. If it doesn't decode, the person sees "This photo format isn't supported. Try a JPEG or PNG."
- The browser re-encodes the crop to 512 × 512 WebP (JPEG if WebP isn't available). Re-encoding drops all metadata, including EXIF and GPS.
- Replace and Remove buttons.

**Admin (People)**
- On a person's admin page, admins can upload or remove that person's picture. The same crop step applies. It needs admin plus aal2, and every change is audited.

**Storage and data**
- A new private bucket, `avatars`. Each picture lives in its own folder, `<profile_id>/<random>.webp`.
- A nullable `profiles.avatar_path`, set only through security definer functions. A person sets their own; an admin with aal2 can set or clear anyone's.
- Only approved staff can read pictures, through signed URLs that last 1 hour and are fetched in batches per page.
- When a picture is replaced or removed, the old file is deleted. Orphans are caught by the existing sweep pattern.
- Uploads count towards the existing hourly upload cap.
- Pending (unapproved) people can't upload. Suspended people's pictures stay stored but are never served, because suspended people are already hidden from the directory and forum lists.

**Display**
- One shared `Avatar` component in three sizes: directory card, forum post, and list row.
- Alt text is the person's name. An image that fails to load falls back to initials.
- Initials circles use KCLC brand colours, picked by name so each person always gets the same colour, and every pairing passes AA contrast.
- Where faces show:
  - the directory card;
  - the forum: thread author, each reply, and the thread list;
  - the admin approvals queue, the People list and the person page;
  - the offboarding page header;
  - My account.

**Policy**
- The access policy gets one line: "A profile picture is a clear photo of you. No children, no group shots, no logos. Admins can remove a picture that doesn't fit."

## Left to the builder
- Which crop library to use (small, keyboard-accessible and MIT-licensed are preferred), or a hand-rolled canvas crop if that's simpler.
- Exact pixel sizes per placement, within the 44 px tap-target rule.
- How the sweep finds orphaned avatar files.

## Review
- A code review, plus a Design Office round on the crop screen, the initials fallback, and faces in the directory, forum and admin.
- It slots in after the Task 8 fix round and Task 10, and before the Dec 26 merge.

// Where a profile picture lives in storage. Shared by the browser and the
// server actions; the storage policies and portal.avatar_path_owner apply the
// same rule: <profile_id>/<uuid>.(webp|jpg).

export const AVATAR_BUCKET = "portal-avatars";

export type AvatarExt = "webp" | "jpg";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH_SHAPE = new RegExp(`^(${UUID})/${UUID}\\.(webp|jpg)$`);

/** A new object name in the profile's folder. Never reused, so nothing is overwritten. */
export function avatarObjectPath(profileId: string, ext: AvatarExt): string {
  return `${profileId}/${crypto.randomUUID()}.${ext}`;
}

/** True when `path` fits the storage rule and sits in `profileId`'s folder. */
export function isAvatarPathFor(profileId: string, path: string): boolean {
  const match = PATH_SHAPE.exec(path);
  return match !== null && match[1] === profileId;
}

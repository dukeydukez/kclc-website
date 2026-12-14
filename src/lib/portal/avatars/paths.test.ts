import { describe, expect, it } from "vitest";
import { AVATAR_BUCKET, avatarObjectPath, isAvatarPathFor } from "./paths";

const P = "11111111-1111-4111-8111-111111111111";

describe("avatarObjectPath", () => {
  it("puts a fresh uuid name in the profile's folder", () => {
    expect(avatarObjectPath("p1", "webp")).toMatch(/^p1\/[0-9a-f-]{36}\.webp$/);
    expect(avatarObjectPath(P, "jpg")).toMatch(new RegExp(`^${P}/[0-9a-f-]{36}\\.jpg$`));
    expect(avatarObjectPath("p1", "webp")).not.toBe(avatarObjectPath("p1", "webp"));
  });

  it("names the portal-avatars bucket", () => {
    expect(AVATAR_BUCKET).toBe("portal-avatars");
  });
});

describe("isAvatarPathFor", () => {
  it("accepts only the storage rule's shape, in that person's folder", () => {
    const own = avatarObjectPath(P, "webp");
    expect(isAvatarPathFor(P, own)).toBe(true);
    expect(isAvatarPathFor(P, avatarObjectPath(P, "jpg"))).toBe(true);
    expect(isAvatarPathFor("22222222-2222-4222-8222-222222222222", own)).toBe(false);
    expect(isAvatarPathFor(P, `${P}/../x.webp`)).toBe(false);
    expect(isAvatarPathFor(P, own.replace(".webp", ".png"))).toBe(false);
    expect(isAvatarPathFor(P, own.toUpperCase())).toBe(false);
  });
});

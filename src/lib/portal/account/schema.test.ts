import { describe, expect, it } from "vitest";
import { feedMinistriesSchema, profileInputFromForm, profileSchema } from "./schema";

const valid = {
  fullName: "Odette Fraser",
  phone: "416-555-0100",
  roleTitle: "Youth Pastor",
  directoryShowEmail: true,
  directoryShowPhone: false,
  emailAnnouncements: true,
  emailDigest: true,
};

function form(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

describe("profileSchema", () => {
  it("accepts a complete profile", () => {
    expect(profileSchema.parse(valid)).toEqual(valid);
  });

  it("rejects directory flags that aren't booleans", () => {
    for (const bad of ["on", "true", 1, null, undefined]) {
      expect(profileSchema.safeParse({ ...valid, directoryShowEmail: bad }).success).toBe(false);
      expect(profileSchema.safeParse({ ...valid, directoryShowPhone: bad }).success).toBe(false);
      expect(profileSchema.safeParse({ ...valid, emailAnnouncements: bad }).success).toBe(false);
    }
  });

  it("rejects a non-boolean emailDigest", () => {
    for (const bad of ["on", "true", 1, null, undefined]) {
      expect(profileSchema.safeParse({ ...valid, emailDigest: bad }).success).toBe(false);
    }
  });

  it("turns blank phone and role title into null so they can be cleared", () => {
    const parsed = profileSchema.parse({ ...valid, phone: "  ", roleTitle: "" });
    expect(parsed.phone).toBeNull();
    expect(parsed.roleTitle).toBeNull();
  });

  it("requires a name and checks the phone format", () => {
    expect(profileSchema.safeParse({ ...valid, fullName: " " }).success).toBe(false);
    expect(profileSchema.safeParse({ ...valid, phone: "call me" }).success).toBe(false);
    expect(profileSchema.parse({ ...valid, phone: "(416) 555.0100" }).phone).toBe("416-555-0100");
    expect(profileSchema.safeParse({ ...valid, roleTitle: "x".repeat(81) }).success).toBe(false);
  });

  it("ignores fields people may not change here", () => {
    const parsed = profileSchema.parse({ ...valid, church_role: "admin", status: "approved" });
    expect(Object.keys(parsed).sort()).toEqual(Object.keys(valid).sort());
  });
});

describe("profileInputFromForm", () => {
  it("reads ticked checkboxes as true and missing ones as false", () => {
    const input = profileInputFromForm(
      form({ fullName: "A B", phone: "", roleTitle: "", directoryShowEmail: "on", emailAnnouncements: "on" }),
    );
    expect(input).toMatchObject({ directoryShowEmail: true, directoryShowPhone: false, emailAnnouncements: true });
  });

  it("reads the weekly digest checkbox", () => {
    expect(profileInputFromForm(form({ fullName: "A B", emailDigest: "on" }))).toMatchObject({ emailDigest: true });
    expect(profileInputFromForm(form({ fullName: "A B" }))).toMatchObject({ emailDigest: false });
  });

  it("passes any other checkbox value through so the schema rejects it", () => {
    const input = profileInputFromForm(form({ fullName: "A B", directoryShowPhone: "yes" }));
    expect(profileSchema.safeParse(input).success).toBe(false);
  });
});

describe("feedMinistriesSchema", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  it("accepts up to 50 UUIDs and removes duplicates", () => {
    expect(feedMinistriesSchema.parse([id(1), id(1), id(2)])).toEqual([id(1), id(2)]);
    expect(feedMinistriesSchema.safeParse(Array.from({ length: 50 }, (_, i) => id(i))).success).toBe(true);
  });

  it("rejects more than 50", () => {
    expect(feedMinistriesSchema.safeParse(Array.from({ length: 51 }, (_, i) => id(i))).success).toBe(false);
  });

  it("rejects anything that isn't a UUID", () => {
    expect(feedMinistriesSchema.safeParse(["youth"]).success).toBe(false);
    expect(feedMinistriesSchema.safeParse([id(1), "'; drop table x; --"]).success).toBe(false);
    expect(feedMinistriesSchema.safeParse("not-an-array").success).toBe(false);
  });

  it("accepts an empty list (all ministries)", () => {
    expect(feedMinistriesSchema.parse([])).toEqual([]);
  });
});

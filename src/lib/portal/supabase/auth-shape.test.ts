import { readFileSync } from "node:fs";
import path from "node:path";
import type { AuthMFAAdminListFactorsParams, Factor, GoTrueAdminMFAApi } from "@supabase/supabase-js";
import { describe, expect, expectTypeOf, it } from "vitest";

// auth.admin.mfa.listFactors is @experimental in auth-js. The calendar feed
// (api/portal/calendar/[token]) and the admin two-step reset rely on its
// shape, so the libraries are pinned to exact versions and this file fails
// to compile (npx tsc --noEmit) if an upgrade changes that shape.

const root = path.resolve(__dirname, "../../../..");
const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
  dependencies: Record<string, string>;
};
const installed = (name: string) =>
  (JSON.parse(readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8")) as { version: string }).version;

type ListFactors = GoTrueAdminMFAApi["listFactors"];

/** A typed stand-in: if the library's types move, this stops compiling. */
const listFactors: ListFactors = async ({ userId }) => ({
  data: {
    factors: [
      { id: `${userId}-1`, factor_type: "totp", status: "verified", created_at: "", updated_at: "" },
      { id: `${userId}-2`, factor_type: "phone", status: "unverified", created_at: "", updated_at: "" },
    ],
  },
  error: null,
});

describe("Supabase auth libraries", () => {
  it.each(["@supabase/supabase-js", "@supabase/ssr"])("%s is pinned to the exact installed version", (name) => {
    expect(manifest.dependencies[name]).toBe(installed(name));
  });

  it("listFactors takes { userId } and returns factors with id, factor_type and status", async () => {
    expectTypeOf<Parameters<ListFactors>[0]>().toEqualTypeOf<AuthMFAAdminListFactorsParams>();
    expectTypeOf<AuthMFAAdminListFactorsParams>().toEqualTypeOf<{ userId: string }>();
    expectTypeOf<Factor["id"]>().toEqualTypeOf<string>();
    expectTypeOf<Factor["factor_type"]>().toExtend<string>();
    expectTypeOf<"totp">().toExtend<Factor["factor_type"]>();
    expectTypeOf<"verified">().toExtend<Factor["status"]>();

    // The exact read the feed does.
    const { data, error } = await listFactors({ userId: "u" });
    if (error) throw error;
    expect(data.factors.some((f) => f.factor_type === "totp" && f.status === "verified")).toBe(true);
    expect(data.factors.map((f) => f.id)).toEqual(["u-1", "u-2"]);
  });
});

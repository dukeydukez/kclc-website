import { describe, expect, it } from "vitest";
import { type PortalFormState, latestState } from "./usePortalAction";

const state = (seq: number, email: string, error: string): PortalFormState => ({
  result: { ok: false, error },
  values: { email },
  attempt: 1,
  seq,
});

describe("latestState", () => {
  it("picks the state from the most recent submission across both forms", () => {
    const signIn = state(3, "a@kclc.org", "Wrong password");
    const magic = state(4, "b@kclc.org", "Check your email");
    expect(latestState(signIn, magic)).toBe(magic);
    expect(latestState({ ...signIn, seq: 5 }, magic)?.values.email).toBe("a@kclc.org");
  });

  it("works even when one form has more attempts than the other", () => {
    const signIn = { ...state(2, "a@kclc.org", "x"), attempt: 3 };
    const magic = { ...state(6, "b@kclc.org", "y"), attempt: 1 };
    expect(latestState(signIn, magic)).toBe(magic);
  });

  it("returns null before anything is submitted", () => {
    const fresh = { result: null, values: {}, attempt: 0, seq: 0 };
    expect(latestState(fresh, fresh)).toBeNull();
  });
});

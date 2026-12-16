import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { isSensitiveFolder, logSensitive, unlockUntil } = await import("./record");

const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const FILE = "22222222-2222-4222-8222-222222222222";
const rpc = vi.fn();
const caller = {
  supabase: { schema: () => ({ rpc }) },
  uid: "u1",
  admin: false,
  superAdmin: false,
  leadership: false,
} as never;

beforeEach(() => {
  rpc.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("logSensitive", () => {
  it("records through log_sensitive_access with the folder, file and path", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await logSensitive(caller, "download", FOLDER, FILE)).toBe(true);
    expect(rpc).toHaveBeenCalledWith("log_sensitive_access", { p_kind: "download", p_folder: FOLDER, p_file: FILE, p_path: null });
  });

  it("treats a duplicate folder_open as success", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "dup" } });
    expect(await logSensitive(caller, "folder_open", FOLDER)).toBe(true);
  });

  it("is false on a refusal, a duplicate of any other kind, or a throw", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "this folder is locked" } });
    expect(await logSensitive(caller, "view", FOLDER, FILE)).toBe(false);
    rpc.mockResolvedValueOnce({ data: null, error: { code: "23505", message: "dup" } });
    expect(await logSensitive(caller, "upload", FOLDER, null, `${FOLDER}/x`)).toBe(false);
    rpc.mockRejectedValueOnce(new Error("network"));
    expect(await logSensitive(caller, "delete", FOLDER, FILE)).toBe(false);
  });
});

describe("folder reads", () => {
  it("isSensitiveFolder asks folder_is_sensitive and throws on error", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await isSensitiveFolder(caller, FOLDER)).toBe(true);
    expect(rpc).toHaveBeenCalledWith("folder_is_sensitive", { folder: FOLDER });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "500" } });
    await expect(isSensitiveFolder(caller, FOLDER)).rejects.toBeTruthy();
  });

  it("unlockUntil returns the database time or null", async () => {
    rpc.mockResolvedValueOnce({ data: "2026-12-16T20:42:00+00:00", error: null });
    expect(await unlockUntil(caller, FOLDER)).toBe("2026-12-16T20:42:00+00:00");
    expect(rpc).toHaveBeenCalledWith("current_unlock_until", { p_folder: FOLDER });
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await unlockUntil(caller, FOLDER)).toBeNull();
  });
});

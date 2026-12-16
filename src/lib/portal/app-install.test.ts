import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { portalInstallMetadata, portalViewport, STAFF_APP } from "./app-install";

// Width and height from a PNG's IHDR chunk.
function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const publicDir = path.resolve(__dirname, "../../../public");
const manifest = JSON.parse(readFileSync(path.join(publicDir, STAFF_APP.manifest.slice(1)), "utf8"));

describe("KCLC Staff home-screen app", () => {
  it("names the app KCLC Staff under the icon", () => {
    expect(manifest.short_name).toBe("KCLC Staff");
    expect(portalInstallMetadata.appleWebApp).toMatchObject({ title: "KCLC Staff", capable: true });
  });

  it("opens the portal as a standalone app, scoped to /portal", () => {
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/portal");
    expect(manifest.scope).toBe("/portal");
    expect(manifest.id).toBe("/portal");
  });

  it("uses the true KCLC navy for the background and theme", () => {
    expect(manifest.background_color).toBe("#131430");
    expect(manifest.theme_color).toBe("#131430");
    expect(portalViewport.themeColor).toBe("#131430");
  });

  it("links the manifest and the apple-touch-icon from the portal only", () => {
    expect(portalInstallMetadata.manifest).toBe(STAFF_APP.manifest);
    expect(portalInstallMetadata.icons).toMatchObject({ apple: STAFF_APP.appleTouchIcon });
  });

  it("leaves the public site without the staff manifest or touch icon", () => {
    // Source check: importing the root layout pulls in next/font, which vitest cannot load.
    const root = readFileSync(path.resolve(__dirname, "../../app/layout.tsx"), "utf8");
    expect(root).not.toMatch(/manifest/);
    expect(root).not.toMatch(/staff-app/);
    expect(root).toMatch(/apple: "\/apple-icon\.png"/);
  });

  it("keeps the manifest outside /portal so the sign-in proxy never gates it", () => {
    expect(STAFF_APP.manifest.startsWith("/portal")).toBe(false);
    for (const icon of manifest.icons) expect(icon.src.startsWith("/portal")).toBe(false);
  });

  it("ships 192 and 512 icons for any use plus a 512 maskable icon", () => {
    const keys = manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`);
    expect(keys).toEqual(expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]));
  });

  it("has every icon file on disk at the size it claims", () => {
    const files = [
      ...manifest.icons.map((i: { src: string; sizes: string }) => ({ src: i.src, size: Number(i.sizes.split("x")[0]) })),
      { src: STAFF_APP.appleTouchIcon, size: 180 },
    ];
    for (const { src, size } of files) {
      const file = path.join(publicDir, src.slice(1));
      expect(existsSync(file), src).toBe(true);
      expect(pngSize(readFileSync(file)), src).toEqual({ width: size, height: size });
    }
  });
});

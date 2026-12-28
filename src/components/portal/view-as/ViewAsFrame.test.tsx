// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { ViewAsFrame, viewAsFrameClass } from "./ViewAsFrame";

afterEach(cleanup);

describe("ViewAsFrame", () => {
  it("adds no box and turns off the shell's own notch padding", () => {
    const { container } = render(<ViewAsFrame warning={false}>x</ViewAsFrame>);
    const frame = container.querySelector("[data-view-as-frame]")!;
    expect(frame.className).toMatch(/(^|\s)contents(\s|$)/);
    expect(frame.className).toContain("[--shell-safe-top:0px]");
  });

  it("reserves the measured bar heights: 92 px plus the notch on a phone, 52 px on desktop", () => {
    const plain = viewAsFrameClass(false);
    expect(plain).toContain("[--view-as-bar-default:calc(92px_+_env(safe-area-inset-top))]");
    expect(plain).toContain("lg:[--view-as-bar-default:52px]");
  });

  it("reserves room for the warning line when there is one", () => {
    const warned = viewAsFrameClass(true);
    expect(warned).toContain("[--view-as-bar-default:calc(149px_+_env(safe-area-inset-top))]");
    expect(warned).toContain("lg:[--view-as-bar-default:89px]");
  });

  it("the shell offsets by the measured height, then the reserved one, and pads for the notch only outside view-as", () => {
    const shell = readFileSync("src/components/portal/PortalShell.tsx", "utf8");
    expect(shell.match(/top-\[var\(--view-as-bar,var\(--view-as-bar-default,0px\)\)\]/g)).toHaveLength(2);
    expect(shell).toContain("pt-[max(0.75rem,var(--shell-safe-top,env(safe-area-inset-top)))]");
    expect(shell).not.toContain("pt-[max(0.75rem,env(safe-area-inset-top))]");
  });
});

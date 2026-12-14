// @vitest-environment jsdom
// D3: the propose form starts on the shared content column (max-w-6xl, lg:px-10).
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { previewFormSetup } from "@/app/portal/preview/calendar/fixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/portal/calendar/actions", () => ({ checkEvent: vi.fn(), saveEvent: vi.fn() }));

const { EventFormPage } = await import("./EventFormPage");

afterEach(cleanup);

describe("EventFormPage", () => {
  it("sits on the same left edge as the other portal screens", () => {
    const { container } = render(<EventFormPage setup={previewFormSetup(false)} />);
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toMatch(/\bmax-w-6xl\b/);
    expect(outer.className).toMatch(/\blg:px-10\b/);
    expect(outer.firstElementChild?.className).toMatch(/\bmax-w-3xl\b/);
  });
});

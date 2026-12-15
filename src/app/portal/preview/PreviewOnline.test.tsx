// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useOnline } from "@/components/portal/online/OnlineContext";
import { PreviewOnline } from "./PreviewOnline";

afterEach(cleanup);

function Ids() {
  const online = useOnline();
  return <p>{online === null ? "hidden" : [...online].sort().join(",") || "nobody"}</p>;
}

describe("PreviewOnline", () => {
  it("provides the ?online ids without the preview viewer", () => {
    render(<PreviewOnline online="p-keisha,p-marcus,p-bo"><Ids /></PreviewOnline>);
    expect(screen.getByText("p-bo,p-marcus")).toBeTruthy();
  });

  it("provides null without ?online", () => {
    render(<PreviewOnline online={undefined}><Ids /></PreviewOnline>);
    expect(screen.getByText("hidden")).toBeTruthy();
  });
});

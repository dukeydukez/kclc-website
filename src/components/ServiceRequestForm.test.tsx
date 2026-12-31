// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ServiceRequestForm from "./ServiceRequestForm";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: true })));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fillAndPick() {
  render(<ServiceRequestForm />);
  fireEvent.click(screen.getByRole("button", { name: /Personal Prayer/ }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Odette Fraser" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "odette@example.com" } });
}

async function submittedForm(): Promise<FormData> {
  fireEvent.click(screen.getByRole("button", { name: "Submit Request" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  return (fetchMock.mock.calls[0][1] as RequestInit).body as FormData;
}

describe("ServiceRequestForm newsletter opt-in", () => {
  it("shows an unticked newsletter box", () => {
    fillAndPick();
    const box = screen.getByRole("checkbox", { name: "Send me the KCLC newsletter" }) as HTMLInputElement;
    expect(box.checked).toBe(false);
  });

  it("sends newsletter=false when the box is left alone", async () => {
    fillAndPick();
    expect((await submittedForm()).get("newsletter")).toBe("false");
  });

  it("sends newsletter=true when the box is ticked", async () => {
    fillAndPick();
    fireEvent.click(screen.getByRole("checkbox", { name: "Send me the KCLC newsletter" }));
    expect((await submittedForm()).get("newsletter")).toBe("true");
  });
});

describe("ServiceRequestForm newsletter consent notice (CASL)", () => {
  it("names the sender, mailing address and contact, says how to unsubscribe, and describes the box", () => {
    fillAndPick();
    const box = screen.getByRole("checkbox", { name: "Send me the KCLC newsletter" });
    const notice = document.getElementById(box.getAttribute("aria-describedby") ?? "");
    expect(notice?.textContent).toContain("Kingsway Community Life Centre, 73 Alness Street, Unit 3, North York, ON");
    expect(notice?.textContent).toContain("admin@kclcministries.org");
    expect(notice?.textContent).toMatch(/Unsubscribe any time/);
  });
});

describe("ServiceRequestForm upload picker", () => {
  function pickWedding() {
    render(<ServiceRequestForm />);
    fireEvent.click(screen.getByRole("button", { name: /Wedding Ceremony/ }));
    return screen.getByLabelText(/Upload completed form/) as HTMLInputElement;
  }
  const pick = (input: HTMLInputElement, file: File) => fireEvent.change(input, { target: { files: [file] } });

  it("offers only PDF, .docx, JPG and PNG (no legacy .doc)", () => {
    expect(pickWedding().accept).toBe(".pdf,.docx,.jpg,.jpeg,.png");
  });

  it("accepts a PDF with no MIME type, as Windows often sends", () => {
    const input = pickWedding();
    pick(input, new File(["%PDF"], "wedding.pdf", { type: "" }));
    expect(screen.getByText("wedding.pdf")).toBeTruthy();
  });

  it("refuses a legacy .doc file", () => {
    const input = pickWedding();
    pick(input, new File(["x"], "wedding.doc", { type: "application/msword" }));
    expect(screen.getByText(/Please upload a PDF/)).toBeTruthy();
    expect(screen.queryByText("wedding.doc")).toBeNull();
  });
});

describe("ServiceRequestForm screen-reader feedback", () => {
  it("tells screen readers whether each service card is selected", () => {
    render(<ServiceRequestForm />);
    const card = screen.getByRole("button", { name: /Personal Prayer/ });
    expect(card.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(card);
    expect(card.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(card);
    expect(card.getAttribute("aria-pressed")).toBe("false");
  });

  it("announces a server error as an alert", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "Too many requests. Try again later." }), { status: 429 }));
    fillAndPick();
    fireEvent.click(screen.getByRole("button", { name: "Submit Request" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Too many requests. Try again later.");
  });

  it("announces a rejected upload as an alert", () => {
    render(<ServiceRequestForm />);
    fireEvent.click(screen.getByRole("button", { name: /Wedding Ceremony/ }));
    const input = screen.getByLabelText(/Upload completed form/);
    fireEvent.change(input, { target: { files: [new File(["x"], "form.exe", { type: "application/octet-stream" })] } });
    expect(screen.getByRole("alert").textContent).not.toBe("");
  });

  it("moves focus to the confirmation once the request is sent", async () => {
    fillAndPick();
    fireEvent.click(screen.getByRole("button", { name: "Submit Request" }));
    const heading = await screen.findByRole("heading", { name: "Request Received" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});

describe("ServiceRequestForm repeat announcements and grouping", () => {
  it("puts the service cards in a named group", () => {
    render(<ServiceRequestForm />);
    const group = screen.getByRole("group", { name: "Choose the services you need" });
    expect(group.querySelectorAll("button[aria-pressed]").length).toBeGreaterThan(0);
  });

  it("re-announces the missing-upload error on a second submit", () => {
    render(<ServiceRequestForm />);
    fireEvent.click(screen.getByRole("button", { name: /Wedding Ceremony/ }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Odette Fraser" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "odette@example.com" } });
    const submit = screen.getByRole("button", { name: "Submit Request" });
    fireEvent.click(submit);
    const first = screen.getByRole("alert");
    fireEvent.click(submit);
    const second = screen.getByRole("alert");
    expect(second.textContent).toBe(first.textContent);
    expect(second).not.toBe(first);
  });

  it("re-announces a rejected upload when the same bad file is picked again", () => {
    render(<ServiceRequestForm />);
    fireEvent.click(screen.getByRole("button", { name: /Wedding Ceremony/ }));
    const input = screen.getByLabelText(/Upload completed form/);
    const bad = () => fireEvent.change(input, { target: { files: [new File(["x"], "form.exe")] } });
    bad();
    const first = screen.getByRole("alert");
    bad();
    expect(screen.getByRole("alert")).not.toBe(first);
  });
});

// @vitest-environment jsdom
// The fields spec §16 adds so Patrick's Word form types straight across: each
// renders with a label tied to it and stores what's typed.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanContent } from "@/lib/portal/plans/content";
import { PLAN_SECTIONS, type SectionKey } from "@/lib/portal/plans/questions";
import { SectionForm } from "./SectionForm";

const saved = vi.fn<(c: PlanContent) => void>();
/** The plan as it stands after the last answer. */
const latest = (): PlanContent => saved.mock.lastCall?.[0] ?? {};

function Harness({ section, initial = {} }: { section: SectionKey; initial?: PlanContent }) {
  const [content, setContent] = useState<PlanContent>(initial);
  const s = PLAN_SECTIONS.find((x) => x.key === section);
  if (!s) throw new Error(section);
  const answer = (id: string, v: unknown) => {
    const next = { ...content, [id]: v };
    setContent(next);
    saved(next);
  };
  return <SectionForm section={s} content={content} onAnswer={answer} />;
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  saved.mockReset();
});

describe("Word form fields", () => {
  it("asks for the version in the profile", () => {
    render(<Harness section="profile" />);
    type("Version", "Draft 1");
    expect(latest().version).toBe("Draft 1");
  });

  it("takes a goal’s target date as free text", () => {
    render(<Harness section="goals" />);
    const target = screen.getAllByLabelText("Target date")[0] as HTMLInputElement;
    expect(target.type).toBe("text");
    fireEvent.change(target, { target: { value: "End of summer" } });
    expect(latest().goal1?.targetDate).toBe("End of summer");
  });

  it("offers each quarter a Status of Proposed or Approved, apart from the support teams", () => {
    render(<Harness section="calendar" />);
    const status = screen.getByRole("group", { name: "Q1 status" });
    expect(Array.from(status.querySelectorAll("label")).map((l) => l.textContent)).toEqual(["Proposed", "Approved"]);
    fireEvent.click(screen.getAllByLabelText("Approved")[0]);
    expect(latest().quarter1?.status).toBe("Approved");
    expect(screen.getAllByLabelText("Operations")).toHaveLength(4);
  });

  it("asks for an owner on each row of the people table", () => {
    render(<Harness section="people" />);
    type("Ministry lead: owner (name)", "Grace");
    type("Volunteers: owner (name)", "Marcus");
    type("Children and family safeguards: owner (name)", "Ada");
    type("Cross-ministry coordination: owner (name)", "Lee");
    expect(latest()).toMatchObject({ leadOwner: "Grace", volunteersOwner: "Marcus", safeguardsOwner: "Ada", coordinationOwner: "Lee" });
  });

  it("shows the budget lines with spending unanswered, with a lower-cost alternative on each", () => {
    render(<Harness section="budget" initial={{ budgetLines: [{ item: "Banners" }] }} />);
    type("Lower-cost alternative", "Reuse last year’s");
    expect(latest().budgetLines).toEqual([{ item: "Banners", lowerCost: "Reuse last year’s" }]);
  });

  it("asks for the date signed, as written, after the leader’s name", () => {
    render(<Harness section="accountability" />);
    type("Date signed", "January 8, 2027");
    expect(latest().dateSigned).toBe("January 8, 2027");
  });

  it("gives Other (describe) a target, review frequency and owner", () => {
    render(<Harness section="accountability" />);
    type("Other (describe): target", "Five baptisms");
    const frequency = screen.getByRole("group", { name: "Other (describe): target" }).querySelector("fieldset") as HTMLElement;
    fireEvent.click(Array.from(frequency.querySelectorAll("input")).find((i) => i.parentElement?.textContent === "Every two months") as HTMLElement);
    expect(latest().otherMeasure).toEqual({ target: "Five baptisms", frequency: "Every two months" });
  });

  it("takes the event’s date, time and location as free text, and a responsible person and due date per delivery row", () => {
    render(<Harness section="events" initial={{ eventCards: [{ name: "Picnic" }] }} />);
    const date = screen.getByLabelText("Proposed date, time and location") as HTMLInputElement;
    expect(date.type).toBe("text");
    fireEvent.change(date, { target: { value: "TBD in May" } });
    type("Approvals: responsible person", "Pastor");
    type("Guest follow-up: due date", "A week after");
    expect(latest().eventCards).toEqual([{ name: "Picnic", date: "TBD in May", approvalsOwner: "Pastor", followUpDue: "A week after" }]);
  });
});

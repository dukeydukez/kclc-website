import { describe, expect, it } from "vitest";
import { type DirectoryProfile, directoryCard, directoryCards, filterCards } from "./view";

const ada: DirectoryProfile = {
  id: "a",
  fullName: "Ada Brown",
  roleTitle: "Youth Pastor",
  showEmail: true,
  showPhone: false,
  email: "ada@kclc.test",
  phone: "416-555-0101",
};

const youthTeam = { ministryId: "y", ministryName: "Youth", role: "team" as const };
const worshipLead = { ministryId: "w", ministryName: "Worship", role: "lead" as const };
const mediaLead = { ministryId: "m", ministryName: "Media", role: "lead" as const };

describe("directoryCard", () => {
  it("hides phone when directory_show_phone is false", () => {
    const card = directoryCard(ada, []);
    expect(card.phone).toBeUndefined();
    expect("phone" in card).toBe(false);
    expect(card.email).toBe("ada@kclc.test");
  });

  it("hides email when directory_show_email is false, even if a value came back", () => {
    const card = directoryCard({ ...ada, showEmail: false, showPhone: true }, []);
    expect("email" in card).toBe(false);
    expect(card.phone).toBe("416-555-0101");
  });

  it("leaves a field out when the flag is on but nothing came back", () => {
    const card = directoryCard({ ...ada, showPhone: true, phone: null }, []);
    expect("phone" in card).toBe(false);
  });

  it("lists Lead before Team memberships", () => {
    const card = directoryCard(ada, [youthTeam, worshipLead, mediaLead]);
    expect(card.ministries.map((m) => [m.name, m.role])).toEqual([
      ["Media", "lead"],
      ["Worship", "lead"],
      ["Youth", "team"],
    ]);
  });

  it("always offers Contact me and falls back to an empty role title", () => {
    const card = directoryCard({ ...ada, roleTitle: null }, []);
    expect(card).toMatchObject({ id: "a", name: "Ada Brown", roleTitle: "", canContact: true });
  });

  it("doesn't change the memberships it was given", () => {
    const given = [youthTeam, worshipLead];
    directoryCard(ada, given);
    expect(given).toEqual([youthTeam, worshipLead]);
  });
});

describe("directoryCards", () => {
  const zed: DirectoryProfile = { id: "z", fullName: "zed Okafor", roleTitle: null, showEmail: false, showPhone: false };
  const bo: DirectoryProfile = { id: "b", fullName: "Bo Chen", roleTitle: null, showEmail: false, showPhone: false };

  it("sorts by name, ignoring case, and gives each person only their own memberships", () => {
    const cards = directoryCards([zed, ada, bo], [
      { profileId: "b", ...worshipLead },
      { profileId: "a", ...youthTeam },
    ]);
    expect(cards.map((c) => c.name)).toEqual(["Ada Brown", "Bo Chen", "zed Okafor"]);
    expect(cards[0].ministries.map((m) => m.name)).toEqual(["Youth"]);
    expect(cards[1].ministries.map((m) => m.name)).toEqual(["Worship"]);
    expect(cards[2].ministries).toEqual([]);
  });
});

describe("filterCards", () => {
  const cards = directoryCards(
    [
      ada,
      { id: "b", fullName: "Bo Chen", roleTitle: "Media Lead", showEmail: false, showPhone: false },
      { id: "c", fullName: "Chloé Dubois", roleTitle: null, showEmail: false, showPhone: false },
    ],
    [
      { profileId: "a", ...youthTeam },
      { profileId: "b", ...mediaLead },
      { profileId: "c", ...youthTeam },
    ],
  );

  it("returns everyone with no filter", () => {
    expect(filterCards(cards, {})).toHaveLength(3);
  });

  it("filters by ministry", () => {
    expect(filterCards(cards, { ministryId: "y" }).map((c) => c.id)).toEqual(["a", "c"]);
  });

  it("searches names ignoring case and accents, trimmed", () => {
    expect(filterCards(cards, { query: "  CHLOE " }).map((c) => c.id)).toEqual(["c"]);
    expect(filterCards(cards, { query: "bro" }).map((c) => c.id)).toEqual(["a"]);
  });

  it("combines ministry and name", () => {
    expect(filterCards(cards, { ministryId: "y", query: "chen" })).toEqual([]);
  });
});

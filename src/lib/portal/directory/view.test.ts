import { describe, expect, it } from "vitest";
import { type DirectoryProfile, directoryCard, directoryCards, filterCards } from "./view";

const ada: DirectoryProfile = {
  id: "a",
  fullName: "Ada Nwosu",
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
    expect(card).toMatchObject({ id: "a", name: "Ada Nwosu", roleTitle: "", canContact: true });
  });

  it("carries the birthday as month and day, the preferred name, and no year by default", () => {
    const card = directoryCard({ ...ada, birthdayMonth: 3, birthdayDay: 4, preferredName: "Sis. Monique" }, []);
    expect(card).toMatchObject({ birthday: "March 4", preferredName: "Sis. Monique", birthYear: null });
  });

  it("carries the year only when one was read (super admins), and only with a birthday", () => {
    expect(directoryCard({ ...ada, birthdayMonth: 3, birthdayDay: 4, birthYear: 1980 }, []).birthYear).toBe(1980);
    expect(directoryCard({ ...ada, birthYear: 1980 }, [])).toMatchObject({ birthday: null, birthYear: null });
  });

  it("has no birthday or preferred name when none was shared, or when the day isn't real", () => {
    expect(directoryCard(ada, [])).toMatchObject({ birthday: null, preferredName: null, birthYear: null });
    expect(directoryCard({ ...ada, birthdayMonth: 4, birthdayDay: 31 }, []).birthday).toBeNull();
  });

  it("drops a preferred name that is blank or the same as the full name, and puts it on one line", () => {
    expect(directoryCard({ ...ada, preferredName: "  " }, []).preferredName).toBeNull();
    expect(directoryCard({ ...ada, preferredName: "Ada Nwosu" }, []).preferredName).toBeNull();
    expect(directoryCard({ ...ada, preferredName: "Sis.\nAda\u200B" }, []).preferredName).toBe("Sis. Ada");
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
    expect(cards.map((c) => c.name)).toEqual(["Ada Nwosu", "Bo Chen", "zed Okafor"]);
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
    expect(filterCards(cards, { query: "nwo" }).map((c) => c.id)).toEqual(["a"]);
  });

  it("combines ministry and name", () => {
    expect(filterCards(cards, { ministryId: "y", query: "chen" })).toEqual([]);
  });

  it("finds people by the name they go by as well as their full name", () => {
    const withPreferred = directoryCards(
      [{ id: "m", fullName: "Monique Brown", roleTitle: null, showEmail: false, showPhone: false, preferredName: "Sis. Monique" }],
      [],
    );
    expect(filterCards(withPreferred, { query: "sis." }).map((c) => c.id)).toEqual(["m"]);
    expect(filterCards(withPreferred, { query: "brown" }).map((c) => c.id)).toEqual(["m"]);
  });
});

import { describe, expect, it } from "vitest";
import { torontoDate } from "../access";
import {
  birthdayOccurrences,
  birthdaysOn,
  celebrationDate,
  displayName,
  formatBirthday,
  isLeapYear,
  isValidMonthDay,
  safeName,
  toBirthdayPeople,
  type BirthdayPerson,
} from "./dates";

const person = (id: string, fullName: string, month: number, day: number, preferredName: string | null = null): BirthdayPerson => ({
  id,
  fullName,
  preferredName,
  month,
  day,
});

describe("isLeapYear and isValidMonthDay", () => {
  it("knows the century rules", () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2027)).toBe(false);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
  });

  it("checks the day against the month, and Feb 29 against the year when given", () => {
    expect(isValidMonthDay(2, 30)).toBe(false);
    expect(isValidMonthDay(2, 29)).toBe(true);
    expect(isValidMonthDay(2, 29, 2023)).toBe(false);
    expect(isValidMonthDay(2, 29, 2024)).toBe(true);
    expect(isValidMonthDay(4, 31)).toBe(false);
    expect(isValidMonthDay(13, 1)).toBe(false);
    expect(isValidMonthDay(1, 0)).toBe(false);
    expect(isValidMonthDay(1.5, 1)).toBe(false);
  });
});

describe("celebrationDate", () => {
  it("moves Feb 29 to Feb 28 in a non-leap year", () => {
    expect(celebrationDate(2, 29, 2027)).toBe("2027-02-28");
    expect(celebrationDate(2, 29, 2028)).toBe("2028-02-29");
    expect(celebrationDate(3, 4, 2027)).toBe("2027-03-04");
  });
});

describe("birthdaysOn", () => {
  const feb28 = person("a", "Ana Feb28", 2, 28);
  const feb29 = person("b", "Ben Feb29", 2, 29);

  it("celebrates a Feb 29 birthday on Feb 28 in a non-leap year", () => {
    expect(birthdaysOn("2027-02-28", [feb28, feb29]).map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("celebrates it on the 29th only in a leap year", () => {
    expect(birthdaysOn("2028-02-28", [feb28, feb29]).map((p) => p.id)).toEqual(["a"]);
    expect(birthdaysOn("2028-02-29", [feb28, feb29]).map((p) => p.id)).toEqual(["b"]);
  });

  it("sorts by display name", () => {
    const list = [person("1", "Zed Zulu", 5, 5), person("2", "Amy Able", 5, 5, "Bea"), person("3", "Cy Cole", 5, 5)];
    expect(birthdaysOn("2027-05-05", list).map((p) => p.id)).toEqual(["2", "3", "1"]);
  });

  it("midnight: 11:30 p.m. Toronto time on March 3 has not reached March 4", () => {
    const today = torontoDate(Date.parse("2027-03-04T04:30:00Z"));
    expect(today).toBe("2027-03-03");
    expect(birthdaysOn(today, [person("m", "Mar Four", 3, 4)])).toEqual([]);
  });
});

describe("birthdayOccurrences", () => {
  const people = [person("nye", "New Years Eve", 12, 31), person("ny", "New Year", 1, 1), person("mid", "Mid Year", 6, 6)];

  it("spans the year boundary with the right year in each key", () => {
    const out = birthdayOccurrences(people, "2026-12-15", "2027-01-15");
    expect(out).toEqual([
      { key: "birthday-nye-2026", profileId: "nye", date: "2026-12-31", title: "Happy Birthday, New Years Eve" },
      { key: "birthday-ny-2027", profileId: "ny", date: "2027-01-01", title: "Happy Birthday, New Year" },
    ]);
  });

  it("uses the preferred name in the title and the Feb 28 rule", () => {
    const out = birthdayOccurrences([person("l", "Leap Day", 2, 29, "Lee")], "2027-02-01", "2027-03-01");
    expect(out).toEqual([{ key: "birthday-l-2027", profileId: "l", date: "2027-02-28", title: "Happy Birthday, Lee" }]);
  });

  it("returns nothing for an inverted range", () => {
    expect(birthdayOccurrences(people, "2027-02-01", "2027-01-01")).toEqual([]);
  });
});

describe("names", () => {
  it("falls back to the full name, and prefers the preferred name", () => {
    expect(displayName(null, "Monique Brown")).toBe("Monique Brown");
    expect(displayName("", "Monique Brown")).toBe("Monique Brown");
    expect(displayName("Sis. Monique", "Monique Brown")).toBe("Sis. Monique");
  });

  it("safeName strips U+202E and folds a newline", () => {
    expect(safeName("Mo\u202Enique\nBrown")).toBe("Monique Brown");
    expect(displayName("Mo\u202Enique", "x")).toBe("Monique");
  });
});

describe("formatBirthday", () => {
  it("formats from a static month table", () => {
    expect(formatBirthday(3, 4)).toBe("March 4");
    expect(formatBirthday(3, 4, 1980)).toBe("March 4, 1980");
    expect(formatBirthday(12, 31)).toBe("December 31");
  });

  it("is empty for a month outside 1 to 12, never \"undefined 4\"", () => {
    expect(formatBirthday(13, 4)).toBe("");
    expect(formatBirthday(0, 4, 1980)).toBe("");
    expect(formatBirthday(4, 31)).toBe("");
  });

  it("is the same in a UTC+14 time zone", () => {
    const before = process.env.TZ;
    process.env.TZ = "Pacific/Kiritimati";
    try {
      expect(formatBirthday(3, 4)).toBe("March 4");
      expect(formatBirthday(3, 4, 1980)).toBe("March 4, 1980");
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });
});

describe("toBirthdayPeople", () => {
  const row = (over: Record<string, unknown>) => ({
    id: "1",
    full_name: "Ann Lee",
    preferred_name: null,
    birthday_month: 3,
    birthday_day: 4,
    status: "approved",
    ...over,
  });

  it("keeps approved rows with a month and day only", () => {
    const out = toBirthdayPeople([
      row({ id: "ok", preferred_name: "Annie" }),
      row({ id: "sus", status: "suspended" }),
      row({ id: "pen", status: "pending" }),
      row({ id: "dec", status: "declined" }),
      row({ id: "nomonth", birthday_month: null }),
      row({ id: "noday", birthday_day: null }),
    ]);
    expect(out).toEqual([{ id: "ok", fullName: "Ann Lee", preferredName: "Annie", month: 3, day: 4 }]);
  });

  it("drops a row that isn't a real calendar day, so April 31 is never rendered", () => {
    const out = toBirthdayPeople([
      row({ id: "apr31", birthday_month: 4, birthday_day: 31 }),
      row({ id: "m13", birthday_month: 13, birthday_day: 1 }),
      row({ id: "d0", birthday_day: 0 }),
      row({ id: "feb29", birthday_month: 2, birthday_day: 29 }),
    ]);
    expect(out.map((p) => p.id)).toEqual(["feb29"]);
  });
});

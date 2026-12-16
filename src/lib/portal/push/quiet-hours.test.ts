import { afterEach, describe, expect, it } from "vitest";
import {
  NIGHT_QUIET,
  PUSH_TIME_ZONE,
  SUNDAY_SERVICE_QUIET,
  describeQuietHours,
  quietUntil,
} from "./quiet-hours";

const at = (iso: string) => new Date(iso);
const ms = (d: Date | null) => (d ? d.getTime() : null);

describe("quiet hours constants", () => {
  it("holds the spec values", () => {
    expect(NIGHT_QUIET).toEqual({ startHour: 21, endHour: 7 });
    expect(SUNDAY_SERVICE_QUIET).toEqual({ weekday: 0, startHour: 9, endHour: 13 });
    expect(PUSH_TIME_ZONE).toBe("America/Toronto");
  });
});

describe("quietUntil", () => {
  it("is null at 20:59 on a Wednesday and holds from 21:00 to Thursday 07:00", () => {
    expect(quietUntil(at("2027-01-13T20:59:00-05:00"))).toBeNull();
    expect(ms(quietUntil(at("2027-01-13T21:00:00-05:00")))).toBe(ms(at("2027-01-14T07:00:00-05:00")));
  });

  it("holds early morning until 07:00 the same day, and 07:00 is open", () => {
    expect(ms(quietUntil(at("2027-01-14T06:59:00-05:00")))).toBe(ms(at("2027-01-14T07:00:00-05:00")));
    expect(quietUntil(at("2027-01-14T07:00:00-05:00"))).toBeNull();
  });

  it("holds Sunday 09:00 to 13:00 only", () => {
    expect(quietUntil(at("2027-01-17T08:59:00-05:00"))).toBeNull();
    expect(ms(quietUntil(at("2027-01-17T09:00:00-05:00")))).toBe(ms(at("2027-01-17T13:00:00-05:00")));
    expect(ms(quietUntil(at("2027-01-17T12:59:00-05:00")))).toBe(ms(at("2027-01-17T13:00:00-05:00")));
    expect(quietUntil(at("2027-01-17T13:00:00-05:00"))).toBeNull();
  });

  it("ends Saturday night at Sunday 07:00, not 13:00", () => {
    expect(ms(quietUntil(at("2027-01-16T22:00:00-05:00")))).toBe(ms(at("2027-01-17T07:00:00-05:00")));
    expect(quietUntil(at("2027-01-17T07:30:00-05:00"))).toBeNull();
  });

  it("holds Sunday night to Monday 07:00", () => {
    expect(ms(quietUntil(at("2027-01-17T21:30:00-05:00")))).toBe(ms(at("2027-01-18T07:00:00-05:00")));
  });

  it("handles spring forward (2027-03-14)", () => {
    expect(ms(quietUntil(at("2027-03-13T23:00:00-05:00")))).toBe(ms(at("2027-03-14T07:00:00-04:00")));
  });

  it("handles fall back (2027-11-07)", () => {
    expect(ms(quietUntil(at("2027-11-06T23:00:00-04:00")))).toBe(ms(at("2027-11-07T07:00:00-05:00")));
  });
});

describe("describeQuietHours", () => {
  it("writes the Account page line", () => {
    expect(describeQuietHours()).toBe(
      "Alerts wait from 9 p.m. to 7 a.m., and on Sundays from 9 a.m. to 1 p.m., then arrive together.",
    );
  });
});

describe("quietUntil ignores the host timezone", () => {
  const original = process.env.TZ;
  afterEach(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  for (const tz of ["Pacific/Kiritimati", "UTC"]) {
    it(`gives the Toronto results under TZ=${tz}`, () => {
      process.env.TZ = tz;
      expect(quietUntil(at("2027-01-13T21:00:00-05:00"))?.toISOString()).toBe("2027-01-14T12:00:00.000Z");
      expect(quietUntil(at("2027-01-17T09:00:00-05:00"))?.toISOString()).toBe("2027-01-17T18:00:00.000Z");
      expect(quietUntil(at("2027-03-13T23:00:00-05:00"))?.toISOString()).toBe("2027-03-14T11:00:00.000Z");
      expect(quietUntil(at("2027-11-06T23:00:00-04:00"))?.toISOString()).toBe("2027-11-07T12:00:00.000Z");
      expect(quietUntil(at("2027-01-13T20:59:00-05:00"))).toBeNull();
    });
  }
});

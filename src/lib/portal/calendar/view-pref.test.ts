import { describe, expect, it } from "vitest";
import { chooseCalendarTab, isPhone, rememberableView, viewCookie } from "./view-pref";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const ANDROID_TABLET = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";

describe("isPhone", () => {
  it("trusts the Sec-CH-UA-Mobile hint when the browser sends it", () => {
    expect(isPhone(MAC, "?1")).toBe(true);
    expect(isPhone(IPHONE, "?0")).toBe(false);
  });

  it("reads iPhones and Android phones from the user agent", () => {
    expect(isPhone(IPHONE, null)).toBe(true);
    expect(isPhone(ANDROID_PHONE, null)).toBe(true);
  });

  it("treats tablets, desktops and a missing user agent as not phones", () => {
    expect(isPhone(IPAD, null)).toBe(false);
    expect(isPhone(ANDROID_TABLET, null)).toBe(false);
    expect(isPhone(MAC, null)).toBe(false);
    expect(isPhone(null, null)).toBe(false);
  });
});

describe("chooseCalendarTab", () => {
  it("uses the tab in the link first", () => {
    expect(chooseCalendarTab({ requested: "month", saved: "agenda", phone: true })).toBe("month");
    expect(chooseCalendarTab({ requested: "queue", saved: "agenda", phone: false })).toBe("queue");
  });

  it("falls back to the person's last choice on this device", () => {
    expect(chooseCalendarTab({ requested: undefined, saved: "month", phone: true })).toBe("month");
    expect(chooseCalendarTab({ requested: undefined, saved: "agenda", phone: false })).toBe("agenda");
  });

  it("opens phones on Agenda and everything else on Month when nothing is saved", () => {
    expect(chooseCalendarTab({ requested: undefined, saved: undefined, phone: true })).toBe("agenda");
    expect(chooseCalendarTab({ requested: undefined, saved: undefined, phone: false })).toBe("month");
  });

  it("ignores unknown values in the link or the cookie", () => {
    expect(chooseCalendarTab({ requested: "week", saved: "queue", phone: true })).toBe("agenda");
    expect(chooseCalendarTab({ requested: ["agenda"], saved: "nonsense", phone: false })).toBe("month");
  });
});

describe("viewCookie", () => {
  it("is scoped to the calendar, kept a year, and never sent cross-site", () => {
    expect(viewCookie("agenda", true)).toBe("kclc_calendar_view=agenda; Path=/portal/calendar; Max-Age=31536000; SameSite=Lax; Secure");
  });

  it("leaves Secure off over plain http so local testing still saves the choice", () => {
    expect(viewCookie("month", false)).toBe("kclc_calendar_view=month; Path=/portal/calendar; Max-Age=31536000; SameSite=Lax");
  });
});

describe("rememberableView", () => {
  it("remembers a Month or Agenda tab the link named and the page showed", () => {
    expect(rememberableView("agenda", "agenda")).toBe("agenda");
    expect(rememberableView("month", "month")).toBe("month");
  });

  it("saves nothing for the phone default, the queue, a non-leader's queue fallback or odd values", () => {
    expect(rememberableView(undefined, "agenda")).toBeUndefined();
    expect(rememberableView("queue", "queue")).toBeUndefined();
    expect(rememberableView("queue", "month")).toBeUndefined();
    expect(rememberableView(["agenda"], "agenda")).toBeUndefined();
    expect(rememberableView("week", "month")).toBeUndefined();
  });
});

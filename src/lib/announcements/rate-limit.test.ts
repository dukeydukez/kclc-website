import { describe, expect, it } from "vitest";
import { clientIp } from "./rate-limit";

const req = (headers: Record<string, string>) => new Request("http://x.local", { headers });

describe("clientIp", () => {
  it("prefers x-vercel-forwarded-for, then x-forwarded-for's first hop, then x-real-ip", () => {
    expect(
      clientIp(req({ "x-vercel-forwarded-for": "203.0.113.9", "x-forwarded-for": "198.51.100.7", "x-real-ip": "192.0.2.1" })),
    ).toBe("203.0.113.9");
    expect(clientIp(req({ "x-forwarded-for": "198.51.100.7, 10.0.0.1", "x-real-ip": "192.0.2.1" }))).toBe("198.51.100.7");
    expect(clientIp(req({ "x-real-ip": "192.0.2.1" }))).toBe("192.0.2.1");
    expect(clientIp(req({}))).toBe("unknown");
  });

  it("takes the first hop of x-vercel-forwarded-for too", () => {
    expect(clientIp(req({ "x-vercel-forwarded-for": " 203.0.113.9 , 10.0.0.1" }))).toBe("203.0.113.9");
  });

  it("skips an empty header and falls through to the next", () => {
    expect(clientIp(req({ "x-vercel-forwarded-for": " ", "x-forwarded-for": "198.51.100.7" }))).toBe("198.51.100.7");
  });

  it.each([
    ["2001:db8:85a3:8d3:1319:8a2e:370:7348", "2001:db8:85a3:8d3::/64"],
    ["2001:DB8:85A3:08D3:1319:8A2E:0370:7348", "2001:db8:85a3:8d3::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["2001:db8::", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["::", "0:0:0:0::/64"],
    ["2001:db8:1:2::abcd", "2001:db8:1:2::/64"],
    ["2001:db8:1::5:6:7", "2001:db8:1:0::/64"],
    ["fe80::1%eth0", "fe80:0:0:0::/64"],
    ["[2001:db8:1:2:3:4:5:6]", "2001:db8:1:2::/64"],
  ])("collapses IPv6 %s to its /64 (%s)", (ip, expected) => {
    expect(clientIp(req({ "x-vercel-forwarded-for": ip }))).toBe(expected);
  });

  it("puts every address in one /64 on the same key", () => {
    const a = clientIp(req({ "x-forwarded-for": "2001:db8:1:2:aaaa::1" }));
    const b = clientIp(req({ "x-forwarded-for": "2001:db8:1:2:bbbb:cccc:dddd:eeee" }));
    const c = clientIp(req({ "x-forwarded-for": "2001:db8:1:3::1" }));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("reads an IPv4-mapped IPv6 address as the IPv4 address", () => {
    expect(clientIp(req({ "x-forwarded-for": "::ffff:203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("leaves IPv4 alone", () => {
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("keeps something unparseable as-is rather than guessing", () => {
    expect(clientIp(req({ "x-forwarded-for": "1:2:3:4:5:6:7:8:9" }))).toBe("1:2:3:4:5:6:7:8:9");
    expect(clientIp(req({ "x-forwarded-for": "1::2::3" }))).toBe("1::2::3");
  });
});

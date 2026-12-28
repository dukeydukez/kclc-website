import { describe, expect, it } from "vitest";
import { SENSITIVE_CLOSED } from "../files/copy";
import {
  FILE_NOT_OPENED_PATH,
  NOT_OPENED_COPY,
  notOpenedHref,
  parseNotOpenedReason,
} from "./file-refusal";

describe("file refusal while viewing", () => {
  it("builds the page link from the reason only", () => {
    expect(notOpenedHref("sensitive")).toBe(`${FILE_NOT_OPENED_PATH}?why=sensitive`);
  });

  it("reads only known reasons from the URL", () => {
    expect(parseNotOpenedReason("preview")).toBe("preview");
    expect(parseNotOpenedReason(["link", "x"])).toBe("link");
    expect(parseNotOpenedReason("<script>")).toBe("missing");
    expect(parseNotOpenedReason(undefined)).toBe("missing");
  });

  it("uses the portal's existing copy for every reason", () => {
    expect(NOT_OPENED_COPY.sensitive).toBe(SENSITIVE_CLOSED);
    expect(Object.values(NOT_OPENED_COPY).every((line) => line.endsWith("."))).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  formatPersonName,
  prefersFamilyNameFirst,
} from "../../apps/api/src/common/person-name";
import {
  formatPersonName as formatPersonNameWeb,
  personNameFieldOrder,
  prefersFamilyNameFirst as prefersFamilyNameFirstWeb,
} from "../../apps/web/src/utils/personName";

describe("person name order", () => {
  it("prefers family-name-first only for Hungarian", () => {
    expect(prefersFamilyNameFirst("hu")).toBe(true);
    expect(prefersFamilyNameFirst("hu-HU")).toBe(true);
    expect(prefersFamilyNameFirst("en")).toBe(false);
    expect(prefersFamilyNameFirst("de")).toBe(false);
    expect(prefersFamilyNameFirstWeb("HU")).toBe(true);
  });

  it("formats display names by locale", () => {
    const person = { firstName: "Dániel", lastName: "Veres" };
    expect(formatPersonName(person, "hu")).toBe("Veres Dániel");
    expect(formatPersonName(person, "en")).toBe("Dániel Veres");
    expect(formatPersonNameWeb(person, "hu")).toBe("Veres Dániel");
    expect(formatPersonName({ firstName: "Ada", lastName: "" }, "hu")).toBe("Ada");
    expect(formatPersonName(null, "hu")).toBe("");
  });

  it("orders form fields for Hungarian last-then-first", () => {
    expect(personNameFieldOrder("hu")).toEqual(["lastName", "firstName"]);
    expect(personNameFieldOrder("en")).toEqual(["firstName", "lastName"]);
  });
});

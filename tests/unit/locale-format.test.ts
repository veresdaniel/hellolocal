import { describe, expect, it } from "vitest";
import { intlLocaleForLang, shortLang } from "../../apps/web/src/utils/intlLocale";
import { formatDate, formatDateTime, formatEventWhen } from "../../apps/web/src/utils/formatDateTime";
import {
  currencyForLang,
  formatCentsForLang,
  formatCountForLang,
  formatMoneyForLang,
} from "../../apps/web/src/utils/formatMoney";

describe("intlLocaleForLang", () => {
  it("maps UI langs to BCP-47 tags", () => {
    expect(shortLang("hu-HU")).toBe("hu");
    expect(intlLocaleForLang("hu")).toBe("hu-HU");
    expect(intlLocaleForLang("en")).toBe("en-GB");
    expect(intlLocaleForLang("de")).toBe("de-DE");
    expect(intlLocaleForLang(undefined)).toBe("hu-HU");
  });
});

describe("formatDateTime helpers", () => {
  it("formats dates differently by locale", () => {
    const iso = "2026-03-15T14:30:00.000Z";
    const hu = formatDate(iso, "hu");
    const en = formatDate(iso, "en");
    expect(hu).toMatch(/2026/);
    expect(en).toMatch(/2026/);
    // hu uses yyyy. mm. dd. style; en-GB uses dd/mm/yyyy
    expect(hu).not.toBe(en);
    expect(formatDateTime(iso, "hu")).toBeTruthy();
    expect(formatEventWhen(iso, null, "hu")).toContain("·");
  });
});

describe("formatMoney helpers", () => {
  it("picks currency by language", () => {
    expect(currencyForLang("hu")).toBe("HUF");
    expect(currencyForLang("en")).toBe("EUR");
    expect(currencyForLang("de")).toBe("EUR");
  });

  it("formats money and cents for locale", () => {
    const hu = formatMoneyForLang(1500, "hu", "HUF");
    const en = formatMoneyForLang(12.5, "en", "EUR");
    expect(hu).toMatch(/1/);
    expect(en).toMatch(/12/);
    expect(formatCentsForLang(19900, "hu", "HUF")).toBeTruthy();
    expect(formatCountForLang(12000, "hu")).toMatch(/12/);
  });
});

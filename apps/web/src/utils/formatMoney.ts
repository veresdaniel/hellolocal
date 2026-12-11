// src/utils/formatMoney.ts
import { intlLocaleForLang, shortLang } from "./intlLocale";

export const DEFAULT_CURRENCY_BY_LANG: Record<string, string> = {
  hu: "HUF",
  en: "EUR",
  de: "EUR",
};

/** Resolve ISO currency for a UI language (platform map optional). */
export function currencyForLang(
  lang?: string | null,
  byLang?: Record<string, string> | null
): string {
  const code = shortLang(lang);
  return byLang?.[code] || DEFAULT_CURRENCY_BY_LANG[code] || DEFAULT_CURRENCY_BY_LANG.hu;
}

/**
 * Format money amount using explicit locale + currency.
 */
export function formatMoney(
  amount: number | null | undefined,
  settings: {
    locale: string;
    currency: string;
  }
): string {
  if (amount === null || amount === undefined) {
    return "";
  }

  try {
    return new Intl.NumberFormat(settings.locale, {
      style: "currency",
      currency: settings.currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount} ${settings.currency}`;
  }
}

/** Format money for a UI language (locale + default currency by lang). */
export function formatMoneyForLang(
  amount: number | null | undefined,
  lang?: string | null,
  currencyCode?: string | null,
  byLang?: Record<string, string> | null
): string {
  if (amount === null || amount === undefined) return "";
  const currency = currencyCode || currencyForLang(lang, byLang);
  const locale = intlLocaleForLang(lang);
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${formatCountForLang(amount, lang)}\u00a0${currency}`;
  }
}

/** Format integer/minor-unit cents for a UI language (e.g. billing). */
export function formatCentsForLang(
  cents: number | null | undefined,
  lang?: string | null,
  currencyCode?: string | null,
  byLang?: Record<string, string> | null
): string {
  if (cents == null) return "";
  return formatMoneyForLang(cents / 100, lang, currencyCode, byLang);
}

/** Locale-aware integer grouping (visitor meters, plan limits). */
export function formatCountForLang(value: number, lang?: string | null): string {
  const locale = intlLocaleForLang(lang);
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
    useGrouping: true,
  }).format(value);
  if (value >= 1000 && formatted.replace(/\D/g, "") === String(value) && !/\D/.test(formatted)) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  }
  return formatted;
}

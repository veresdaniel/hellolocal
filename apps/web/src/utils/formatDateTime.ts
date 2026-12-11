import { intlLocaleForLang } from "./intlLocale";

export type DateInput = string | number | Date | null | undefined;

function toDate(value: DateInput): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Calendar date only (locale-aware). */
export function formatDate(
  value: DateInput,
  lang?: string | null,
  options?: Intl.DateTimeFormatOptions
): string {
  const date = toDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat(intlLocaleForLang(lang), {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...options,
  }).format(date);
}

/** Date + time (locale-aware). */
export function formatDateTime(
  value: DateInput,
  lang?: string | null,
  options?: Intl.DateTimeFormatOptions
): string {
  const date = toDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat(intlLocaleForLang(lang), {
    dateStyle: "medium",
    timeStyle: "short",
    ...options,
  }).format(date);
}

/** Public event when-range: long date + time, optional end. */
export function formatEventWhen(
  startIso: string,
  endIso: string | null | undefined,
  lang?: string | null
): string {
  const start = toDate(startIso);
  if (!start) return "";
  const locale = intlLocaleForLang(lang);
  const dateFmt = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const timeFmt = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
  const end = toDate(endIso);
  if (!end) return `${dateFmt.format(start)} · ${timeFmt.format(start)}`;
  const sameDay =
    start.getFullYear() === end.getFullYear() &&
    start.getMonth() === end.getMonth() &&
    start.getDate() === end.getDate();
  if (sameDay) {
    return `${dateFmt.format(start)} · ${timeFmt.format(start)}–${timeFmt.format(end)}`;
  }
  return `${dateFmt.format(start)}, ${timeFmt.format(start)} – ${dateFmt.format(end)}, ${timeFmt.format(end)}`;
}

/** Single event start for cards/lists (long date + time). */
export function formatEventStart(value: DateInput, lang?: string | null): string {
  const date = toDate(value);
  if (!date) return "";
  return new Intl.DateTimeFormat(intlLocaleForLang(lang), {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Person name display / form order by UI locale.
 * Hungarian (hu): family name then given name (Vezetéknév Keresztnév).
 * Other languages: given name then family name.
 */

export type PersonNameParts = {
  firstName?: string | null;
  lastName?: string | null;
};

export function prefersFamilyNameFirst(lang?: string | null): boolean {
  const code = (lang || "").toLowerCase().split("-")[0];
  return code === "hu";
}

/** Visible full name for the active UI language. */
export function formatPersonName(
  person: PersonNameParts | null | undefined,
  lang?: string | null
): string {
  if (!person) return "";
  const given = String(person.firstName ?? "").trim();
  const family = String(person.lastName ?? "").trim();
  if (!given && !family) return "";
  if (!given) return family;
  if (!family) return given;
  return prefersFamilyNameFirst(lang) ? `${family} ${given}` : `${given} ${family}`;
}

/** Form field order for first/last name inputs. */
export function personNameFieldOrder(lang?: string | null): Array<"lastName" | "firstName"> {
  return prefersFamilyNameFirst(lang) ? ["lastName", "firstName"] : ["firstName", "lastName"];
}

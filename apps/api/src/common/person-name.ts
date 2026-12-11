/**
 * Person name display order by locale.
 * Hungarian (hu): family then given. Other languages: given then family.
 */

export type PersonNameParts = {
  firstName?: string | null;
  lastName?: string | null;
};

export function prefersFamilyNameFirst(lang?: string | null): boolean {
  const code = (lang || "").toLowerCase().split("-")[0];
  return code === "hu";
}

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

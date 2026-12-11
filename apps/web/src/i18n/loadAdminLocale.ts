import i18n from "./config";

const adminModules = import.meta.glob("./locales/*/admin.json") as Record<
  string,
  () => Promise<{ default: Record<string, unknown> }>
>;

const loaded = new Set<string>();

export function adminLocaleReady(lang: string | null | undefined): boolean {
  const code = (lang || "").toLowerCase().split("-")[0];
  return !!code && loaded.has(code);
}

/** Pull the admin dictionary into i18n after the public shell has booted. */
export async function loadAdminLocale(lang: string | null | undefined): Promise<void> {
  const code = (lang || "").toLowerCase().split("-")[0];
  if (!code || loaded.has(code)) return;
  const loader = adminModules[`./locales/${code}/admin.json`];
  if (!loader) return;
  const mod = await loader();
  i18n.addResourceBundle(code, "translation", { admin: structuredClone(mod.default) }, true, true);
  loaded.add(code);
}

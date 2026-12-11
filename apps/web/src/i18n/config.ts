// src/i18n/config.ts
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { DEFAULT_LANG, LANG_VALUES } from "../app/config";
import { I18N_STORAGE_KEY, normalizeLang, preferredLang} from "../app/browserLang";
import catalog from "./languages.json";

const catalogCodes = catalog.languages.map((language) => language.code);
if (
  catalog.fallback !== DEFAULT_LANG ||
  catalogCodes.length !== LANG_VALUES.length ||
  LANG_VALUES.some((code, index) => catalogCodes[index] !== code)
) {
  throw new Error("src/i18n/languages.json must list the same codes, in the same order, as LANG_VALUES");
}

type LocaleModule = Record<string, unknown>;
// Public dictionaries load per language. Admin copy stays out of this graph.
const localeModules = import.meta.glob(
  "./locales/*/{public,common,cookieConsent,error,offline,validation,underConstruction}.json",
) as Record<string, () => Promise<{ default: LocaleModule }>>;

const loadedLangs = new Set<string>();

async function loadPublicLocale(lang: string | null | undefined): Promise<void> {
  const code = normalizeLang(lang || "") || "";
  if (!code || loadedLangs.has(code)) return;
  const prefix = `./locales/${code}/`;
  const jobs = Object.entries(localeModules).filter(([path]) => path.startsWith(prefix));
  if (!jobs.length) return;
  const bundle: Record<string, LocaleModule> = {};
  await Promise.all(
    jobs.map(async ([path, load]) => {
      const namespace = path.split("/").pop()?.replace(/\.json$/, "") || "";
      if (!namespace) return;
      const mod = await load();
      bundle[namespace] = structuredClone(mod.default);
    }),
  );
  i18n.addResourceBundle(code, "translation", bundle, true, true);
  loadedLangs.add(code);
}

i18n
  .use({
    type: "languageDetector",
    async: false,
    detect: () => preferredLang(),
    init: () => undefined,
    cacheUserLanguage: (lng: string) => {
      const normalized = normalizeLang(lng);
      if (!normalized) return;
      try {
        window.localStorage.setItem(I18N_STORAGE_KEY, normalized);
      } catch {
        /* ignore */
      }
    },
  })
  .use(initReactI18next)
  .init({
    resources: {},
    fallbackLng: [preferredLang(), "en", DEFAULT_LANG],
    defaultNS: "translation",
    interpolation: {
      escapeValue: false, // React already escapes values
    },
  });

const bootLang = preferredLang();
export const i18nReady: Promise<void> = loadPublicLocale(bootLang).then(() => {
  if (bootLang !== "en") void loadPublicLocale("en");
  if (bootLang !== DEFAULT_LANG) void loadPublicLocale(DEFAULT_LANG);
});

i18n.on("languageChanged", (lng) => {
  void loadPublicLocale(lng);
});

export default i18n;

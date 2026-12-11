import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { adminLocaleReady, loadAdminLocale } from "./loadAdminLocale";

/** True once the admin dictionary for the active language is in i18n. */
export function useAdminLocale(): boolean {
  const { i18n } = useTranslation();
  const [ready, setReady] = useState(() => adminLocaleReady(i18n.language));

  useEffect(() => {
    let cancelled = false;
    if (adminLocaleReady(i18n.language)) {
      setReady(true);
      return;
    }
    setReady(false);
    void loadAdminLocale(i18n.language).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [i18n.language]);

  return ready;
}

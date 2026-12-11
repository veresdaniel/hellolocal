import { createContext, useContext } from "react";

/** Collection pages replace the layout's default region name. Null keeps the region. */
export const FooterBrandContext = createContext<{
  label: string | null;
  setLabel: (label: string | null) => void;
}>({ label: null, setLabel: () => undefined });

export function useFooterBrand() {
  return useContext(FooterBrandContext);
}

import { useLayoutEffect } from "react";

/** Lock html/body/#root to the dynamic visual viewport while the map fills the screen. */
export function useMapViewportLock(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.classList.add("hl-map-viewport");
    return () => {
      root.classList.remove("hl-map-viewport");
    };
  }, [active]);
}

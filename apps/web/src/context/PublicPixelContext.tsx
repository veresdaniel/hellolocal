/**
 * A detail page can replace the region pixel with its own resolved ID.
 * `active` stays true while that page is mounted, even when the ID is empty.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

type PixelOverride = { active: boolean; id: string | null };

type PublicPixelContextValue = {
  override: PixelOverride;
  setOverride: (next: PixelOverride) => void;
};

const EMPTY: PixelOverride = { active: false, id: null };
const PublicPixelContext = createContext<PublicPixelContextValue | null>(null);

export function PublicPixelProvider({ children }: { children: ReactNode }) {
  const [override, setOverrideState] = useState<PixelOverride>(EMPTY);
  const setOverride = useCallback((next: PixelOverride) => {
    setOverrideState(next);
  }, []);
  const value = useMemo(() => ({ override, setOverride }), [override, setOverride]);
  return <PublicPixelContext.Provider value={value}>{children}</PublicPixelContext.Provider>;
}

/** While mounted and enabled, this page owns the pixel. Pass null to load none. */
export function usePublicPixelOverride(pixelId: string | null | undefined, enabled = true) {
  const ctx = useContext(PublicPixelContext);
  const setOverride = ctx?.setOverride;
  useEffect(() => {
    if (!setOverride || !enabled) return;
    const id = pixelId?.trim() || null;
    setOverride({ active: true, id });
    return () => setOverride(EMPTY);
  }, [setOverride, pixelId, enabled]);
}

export function useHasPixelProvider(): boolean {
  return useContext(PublicPixelContext) != null;
}

export function usePublicPixelOverrideState(): PixelOverride {
  return useContext(PublicPixelContext)?.override ?? EMPTY;
}

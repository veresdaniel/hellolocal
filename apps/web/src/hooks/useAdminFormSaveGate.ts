import { useLayoutEffect, useMemo, useRef, useState } from "react";

/** Stable JSON for dirty compares (sorted object keys). */
export function stableFormSnapshot(value: unknown): string {
  const normalize = (input: unknown): unknown => {
    if (input === null || typeof input !== "object") return input;
    if (Array.isArray(input)) return input.map(normalize);
    const entries = Object.entries(input as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b)
    );
    const out: Record<string, unknown> = {};
    for (const [key, val] of entries) out[key] = normalize(val);
    return out;
  };
  return JSON.stringify(normalize(value));
}

export type AdminFormSaveMode = "create" | "update";

type UseAdminFormSaveGateArgs = {
  /** True while the create/edit form is open. */
  active: boolean;
  mode: AdminFormSaveMode;
  /** Form values to track for dirty detection. */
  value: unknown;
  /**
   * Session key that changes when opening a different create/edit session
   * (e.g. `"new"` or the editing entity id). Baseline is captured when this changes
   * while active.
   */
  sessionKey: string | null;
  /**
   * Bump after async hydrate or successful save+reload so the baseline
   * re-captures the current value without closing the form.
   */
  baselineNonce?: number | string;
  /** All required fields currently filled (no side effects). */
  requiredValid: boolean;
};

/**
 * Admin save gating:
 * - Create: enabled only when required fields are filled
 * - Update: enabled only when dirty (and required still valid)
 */
export function useAdminFormSaveGate({
  active,
  mode,
  value,
  sessionKey,
  baselineNonce = 0,
  requiredValid,
}: UseAdminFormSaveGateArgs): {
  isDirty: boolean;
  saveDisabled: boolean;
} {
  const [baseline, setBaseline] = useState<string | null>(null);
  const lastSession = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (!active || !sessionKey) {
      setBaseline(null);
      lastSession.current = null;
      return;
    }
    const token = `${sessionKey}::${baselineNonce}`;
    if (lastSession.current !== token) {
      lastSession.current = token;
      setBaseline(stableFormSnapshot(value));
    }
    // Intentionally omit `value`: baseline freezes at session open / nonce bump.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, sessionKey, baselineNonce]);

  const current = useMemo(() => stableFormSnapshot(value), [value]);
  const isDirty = Boolean(active && baseline !== null && current !== baseline);

  const saveDisabled = !active
    ? true
    : mode === "create"
      ? !requiredValid
      : !isDirty || !requiredValid;

  return { isDirty, saveDisabled };
}

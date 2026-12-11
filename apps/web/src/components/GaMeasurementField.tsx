import type { CSSProperties } from "react";
import { AdminFieldInfo } from "./AdminFieldInfo";
import { GaConsoleLink } from "./GaConsoleLink";

const labelStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "4px 6px",
  marginBottom: 8,
  fontSize: "clamp(15px, 3.5vw, 16px)",
  fontWeight: 600,
  color: "var(--admin-ink, #0f172a)",
  fontFamily: "var(--admin-font)",
};

type GaMeasurementFieldProps = {
  label: string;
  help?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint: string;
  disabled?: boolean;
};

/** Same label, type size, and contrast as the other admin form fields. */
export function GaMeasurementField({
  label,
  help,
  value,
  onChange,
  error,
  hint,
  disabled,
}: GaMeasurementFieldProps) {
  const tip = [help, hint].filter((part) => part && part.trim()).join(" — ");

  return (
    <div style={{ marginBottom: 16 }}>
      <label style={labelStyle}>
        {label}
        {tip ? <AdminFieldInfo text={tip} /> : null}
      </label>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="G-XXXXXXXX"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          style={{
            flex: "1 1 240px",
            minWidth: 0,
            padding: 12,
            fontSize: 16,
            color: "var(--admin-ink, #0f172a)",
            background: disabled ? "#f8fafc" : "#fff",
            border: error ? "1px solid #dc2626" : "1px solid #ddd",
            borderRadius: 4,
            fontFamily: "var(--admin-font)",
          }}
        />
        <GaConsoleLink measurementId={value} />
      </div>
      {error ? (
        <p
          style={{
            margin: "8px 0 0",
            color: "#991b1b",
            fontSize: 15,
            lineHeight: 1.45,
            fontFamily: "var(--admin-font)",
          }}
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

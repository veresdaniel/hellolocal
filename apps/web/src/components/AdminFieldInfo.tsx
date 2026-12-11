import { useId, useState, type ReactNode } from "react";

type Props = {
  /** Hint shown on hover / focus / tap. */
  text: string;
  /** Accessible name for the info control (defaults to text). */
  label?: string;
  children?: ReactNode;
};

/**
 * Compact field help: a small ⓘ next to a label. Hover/focus (and tap on
 * touch) reveals the hint so forms stay dense without wrapping helper copy.
 */
export function AdminFieldInfo({ text, label, children }: Props) {
  const tipId = useId();
  const [open, setOpen] = useState(false);
  if (!text.trim()) return children ? <>{children}</> : null;

  return (
    <span className={`admin-field-info${open ? " is-open" : ""}`}>
      {children}
      <button
        type="button"
        className="admin-field-info__btn"
        aria-label={label || text}
        aria-describedby={tipId}
        aria-expanded={open}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        onBlur={() => setOpen(false)}
      >
        <span aria-hidden="true">i</span>
      </button>
      <span id={tipId} className="admin-field-info__tip" role="tooltip">
        {text}
      </span>
    </span>
  );
}

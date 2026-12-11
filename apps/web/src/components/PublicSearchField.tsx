import type { ChangeEvent } from "react";

type PublicSearchFieldProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
  className?: string;
};

/** Public list search: magnifying glass and the same field on every list. */
export function PublicSearchField({
  id,
  value,
  onChange,
  placeholder,
  label,
  className,
}: PublicSearchFieldProps) {
  return (
    <div className={className ? `hl-search ${className}` : "hl-search"}>
      <label htmlFor={id} className="hl-visually-hidden">
        {label || placeholder}
      </label>
      <svg className="hl-search__icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M16 16.5 20 20.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
      <input
        id={id}
        type="search"
        className="hl-search__input"
        placeholder={placeholder}
        value={value}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
        aria-label={label || placeholder}
      />
    </div>
  );
}

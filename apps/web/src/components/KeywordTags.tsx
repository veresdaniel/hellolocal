import { useState } from "react";

/** Split a stored keyword string. Tags themselves are free text; comma only separates them. */
export function parseKeywordList(value: string | string[] | null | undefined): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => item.trim()).filter(Boolean);
  }
  if (!value) return [];
  return value
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

type KeywordTagsProps = {
  value: string[];
  onChange: (keywords: string[]) => void;
  placeholder?: string;
};

/**
 * Free-text keyword tags. Enter, comma, or leaving the field commits the draft.
 * The draft stays local so a trailing comma is not stripped by a controlled join.
 */
export function KeywordTags({ value, onChange, placeholder }: KeywordTagsProps) {
  const [draft, setDraft] = useState("");

  const add = (raw: string) => {
    const parts = raw
      .split(/[,;\n]/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (!parts.length) {
      setDraft("");
      return;
    }
    const next = [...value];
    for (const part of parts) {
      if (!next.some((keyword) => keyword.toLowerCase() === part.toLowerCase())) {
        next.push(part);
      }
    }
    onChange(next);
    setDraft("");
  };

  return (
    <div className="admin-chip-input">
      {value.map((keyword, index) => (
        <span key={`${keyword}-${index}`} className="admin-keyword-tag">
          {keyword}
          <button
            type="button"
            className="admin-keyword-tag__remove"
            aria-label={keyword}
            onClick={() => onChange(value.filter((item) => item !== keyword))}
          >
            ×
          </button>
        </span>
      ))}
      <input
        type="text"
        className="admin-chip-input__field"
        value={draft}
        placeholder={value.length === 0 ? placeholder : ""}
        onChange={(event) => {
          const next = event.target.value;
          if (/[,;\n]/.test(next)) {
            add(next);
            return;
          }
          setDraft(next);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add(draft);
            return;
          }
          if (event.key === "Backspace" && draft === "" && value.length > 0) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => {
          if (draft.trim()) add(draft);
        }}
      />
    </div>
  );
}

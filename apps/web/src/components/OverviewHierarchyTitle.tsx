import { Fragment } from "react";
import { LandingInline, landingPlain } from "./LandingHtml";

const SEPARATOR = /\s*(?:→|->|›)\s*/;

/** Split admin/locale hierarchy titles that still use text arrows. */
export function splitHierarchyParts(value: string | null | undefined): string[] | null {
  const plain = landingPlain(value);
  if (!plain || !SEPARATOR.test(plain)) return null;
  const parts = plain.split(SEPARATOR).map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? parts : null;
}

function HierarchyChevron() {
  return (
    <svg
      className="overview__hierarchy-chevron"
      viewBox="0 0 16 16"
      width="12"
      height="12"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M6 3.5 L10.5 8 L6 12.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Overview difference title: replace ugly → glyphs with a vertically centered
 * chevron icon. Falls back to LandingInline when there is no hierarchy separator.
 */
export function OverviewHierarchyTitle({ html }: { html: string | null | undefined }) {
  const parts = splitHierarchyParts(html);
  if (!parts) return <LandingInline html={html} />;

  const label = landingPlain(html);
  return (
    <span className="overview__hierarchy" aria-label={label}>
      {parts.map((part, index) => (
        <Fragment key={`${index}-${part}`}>
          {index > 0 ? <HierarchyChevron /> : null}
          <span className="overview__hierarchy-part">{part}</span>
        </Fragment>
      ))}
    </span>
  );
}

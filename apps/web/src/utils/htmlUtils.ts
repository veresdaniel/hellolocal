/**
 * Utility functions for HTML content manipulation
 */

/**
 * Strips HTML tags from a string and returns plain text
 * @param html - HTML string
 * @returns Plain text without HTML tags
 */
export function stripHtml(html: string | null | undefined): string {
  if (!html) return "";

  // Prefer DOMParser text extraction (no live document attachment / script execution)
  if (typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      return (doc.body.textContent || "").trim();
    } catch {
      /* fall through */
    }
  }

  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * True when HTML (or plain text) has visible copy — not empty tags, `&nbsp;`, or whitespace.
 * Public pages should skip entire sections when this is false (do not reserve height).
 */
export function hasRichTextContent(html: string | null | undefined): boolean {
  if (!html || !html.trim()) return false;
  const text = stripHtml(html).replace(/\u00a0/g, " ").trim();
  if (text.length > 0) return true;
  // Media-only blocks still count as content.
  return /<(img|video|iframe|svg|table|gallery)\b/i.test(html);
}

/**
 * Truncates text to a maximum number of characters
 * @param text - Text to truncate
 * @param maxLength - Maximum length
 * @param suffix - Suffix to add if truncated (default: "...")
 * @returns Truncated text
 */
export function truncateText(text: string, maxLength: number, suffix: string = "..."): string {
  if (!text || text.length <= maxLength) return text;
  return text.substring(0, maxLength - suffix.length).trim() + suffix;
}

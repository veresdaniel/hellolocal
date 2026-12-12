// src/components/SocialShareButtons.tsx
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { trackGtmShare } from "../lib/gtmEvents";

interface SocialShareButtonsProps {
  url: string;
  title: string;
  description?: string;
  image?: string;
  contentType?: string;
  itemId?: string;
  /** Smaller Facebook / WhatsApp / copy row for list card footers. */
  compact?: boolean;
}

type SharePlatform = "facebook" | "twitter" | "linkedin" | "whatsapp" | "email";

function shareButtonStyle(background: string, size: number): CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: size,
    height: size,
    padding: 0,
    background,
    color: "white",
    border: "none",
    borderRadius: "50%",
    cursor: "pointer",
    transition: "transform 0.15s ease, box-shadow 0.15s ease",
    boxShadow: "0 1px 4px rgba(0, 0, 0, 0.18)",
    flex: "none",
  };
}

export function SocialShareButtons({
  url,
  title,
  description,
  contentType = "page",
  itemId,
  compact = false,
}: SocialShareButtonsProps) {
  const { t } = useTranslation();
  const size = compact ? 26 : 32;
  const icon = compact ? 13 : 16;

  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);
  const encodedDescription = encodeURIComponent(description || "");
  // Tweet text only — `via` is a Twitter handle, not a description field.
  const encodedTweetText = encodeURIComponent(
    description ? `${title} — ${description}` : title
  );

  const shareLinks: Record<SharePlatform, string> = {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    twitter: `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTweetText}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    whatsapp: `https://wa.me/?text=${encodedTitle}%20${encodedUrl}`,
    email: `mailto:?subject=${encodedTitle}&body=${encodedDescription}%20${encodedUrl}`,
  };

  const handleShare = (platform: SharePlatform) => {
    trackGtmShare({ method: platform, contentType, itemId });
    const shareUrl = shareLinks[platform];
    if (platform === "email") {
      window.location.href = shareUrl;
    } else {
      window.open(shareUrl, "_blank", "width=600,height=400,scrollbars=yes,resizable=yes");
    }
  };

  const handleCopyLink = async () => {
    trackGtmShare({ method: "copy", contentType, itemId });
    try {
      await navigator.clipboard.writeText(url);
      alert(t("public.linkCopied"));
    } catch (err) {
      console.error("Failed to copy link", err);
    }
  };

  const platforms: SharePlatform[] = compact
    ? ["facebook", "whatsapp"]
    : ["facebook", "twitter", "linkedin", "whatsapp", "email"];

  const icons: Record<SharePlatform, ReactNode> = {
    facebook: (
      <svg width={icon} height={icon} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
    twitter: (
      <svg width={icon - 2} height={icon - 2} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
    linkedin: (
      <svg width={icon - 1} height={icon - 1} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    ),
    whatsapp: (
      <svg width={icon} height={icon} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
      </svg>
    ),
    email: (
      <svg
        width={icon - 1}
        height={icon - 1}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
        <polyline points="22,6 12,13 2,6" />
      </svg>
    ),
  };

  const colors: Record<SharePlatform, string> = {
    facebook: "#1877f2",
    twitter: "#000000",
    linkedin: "#0077b5",
    whatsapp: "#25d366",
    email: "#ea4335",
  };

  const labels: Record<SharePlatform, string> = {
    facebook: "Share on Facebook",
    twitter: "Share on Twitter",
    linkedin: "Share on LinkedIn",
    whatsapp: "Share on WhatsApp",
    email: "Share via Email",
  };

  return (
    <div
      className={compact ? "social-share social-share--compact" : "social-share"}
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: compact ? 6 : 8,
        alignItems: "center",
      }}
    >
      {platforms.map((platform) => (
        <button
          key={platform}
          type="button"
          onClick={() => handleShare(platform)}
          aria-label={labels[platform]}
          style={shareButtonStyle(colors[platform], size)}
        >
          {icons[platform]}
        </button>
      ))}
      <button
        type="button"
        onClick={handleCopyLink}
        aria-label="Copy Link"
        style={shareButtonStyle("#1b1730", size)}
      >
        <svg
          width={icon - 1}
          height={icon - 1}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      </button>
    </div>
  );
}

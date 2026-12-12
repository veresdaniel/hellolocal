import { SocialShareButtons } from "./SocialShareButtons";
import { absoluteCanonical } from "../seo/canonical";

/**
 * Compact share row for list card footers.
 * Stops navigation when the card itself is wrapped in a link.
 */
export function ListCardShare({
  pathOrUrl,
  title,
  description,
  contentType,
  itemId,
}: {
  /** Absolute URL or site path (`/hu/...`). */
  pathOrUrl: string;
  title: string;
  description?: string;
  contentType?: string;
  itemId?: string;
}) {
  const url = /^https?:\/\//i.test(pathOrUrl)
    ? pathOrUrl
    : absoluteCanonical(pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`);

  return (
    <div
      className="list-card__share"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <SocialShareButtons
        compact
        url={url}
        title={title}
        description={description}
        contentType={contentType}
        itemId={itemId}
      />
    </div>
  );
}

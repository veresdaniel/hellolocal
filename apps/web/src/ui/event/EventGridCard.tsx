import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Event } from "../../api/places.api";
import { buildUrl } from "../../app/urls";
import { ListScopeTags } from "../../components/ListScopeTags";
import { useRouteCtx } from "../../app/useRouteCtx";
import { ImageWithSkeleton } from "../../components/ImageWithSkeleton";
import { sanitizeImageUrl } from "../../utils/urlValidation";
import { formatEventStart } from "../../utils/formatDateTime";
import "../../styles/list-card.css";

export function EventGridCard({
  event,
  placeholderImage,
  index = 0,
  showTownTag = true,
  listTownSlug,
}: {
  event: Event;
  placeholderImage?: string | null;
  /** Grid index — first cards are LCP candidates. */
  index?: number;
  showTownTag?: boolean;
  listTownSlug?: string | null;
}) {
  const { lang, siteKey } = useRouteCtx();
  const { t } = useTranslation();
  const imageUrl = sanitizeImageUrl(event.heroImage) || sanitizeImageUrl(placeholderImage) || null;
  const hasValidSlug = Boolean(event.slug && event.slug !== event.id);
  const when = formatEventStart(event.startDate, lang);

  const card = (
    <article
      className="list-card"
      style={{
        ["--list-accent" as string]: "#c45c26",
        opacity: hasValidSlug ? 1 : 0.75,
      }}
    >
      <div className="list-card__media" style={{ background: "#c45c26" }}>
        {imageUrl ? (
          <div className="list-card__media-fill">
            <ImageWithSkeleton
              src={imageUrl}
              alt=""
              priority={index < 2}
              width={500}
              height={320}
              sizes="(max-width: 680px) 92vw, (max-width: 1040px) 45vw, 30vw"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center top",
                display: "block",
              }}
              skeletonStyle={{ borderRadius: 0 }}
            />
          </div>
        ) : null}
      </div>
      <div className="list-card__body">
        <h3 className="list-card__title">
          {event.isPinned ? "📌 " : ""}
          {event.name}
        </h3>
        <div className="list-card__meta">{when}</div>
        <p className="list-card__copy">{event.shortDescription || "\u00a0"}</p>
        <div className="list-card__extra">{event.placeName ? `📍 ${event.placeName}` : "\u00a0"}</div>
        <div className="list-card__footer">
          <span className={hasValidSlug ? "card-read-more" : undefined} style={hasValidSlug ? undefined : { color: "#8a829c" }}>
            {hasValidSlug
              ? t("public.readMore")
              : t("public.placeSlugMissing") || "Részletek hamarosan..."}
          </span>
        </div>
      </div>
    </article>
  );

  const scopeTags = (
    <ListScopeTags
      lang={lang}
      siteKey={event.siteKey || siteKey}
      townLabel={event.townName}
      townSlug={event.townSlug}
      showTownTag={showTownTag}
      listTownSlug={listTownSlug}
      categoryLabel={event.category}
      section="events"
    />
  );

  if (!hasValidSlug) {
    return (
      <div className="list-card-wrap" style={{ ["--list-accent" as string]: "#c45c26" }}>
        {card}
        {scopeTags}
      </div>
    );
  }

  return (
    <div className="list-card-wrap" style={{ ["--list-accent" as string]: "#c45c26" }}>
      <Link
        to={buildUrl({ lang, siteKey, path: `event/${event.slug}` })}
        style={{ display: "flex", flex: 1, minWidth: 0, textDecoration: "none", color: "inherit" }}
      >
        {card}
      </Link>
      {scopeTags}
    </div>
  );
}

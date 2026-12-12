import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { SlugEntityType } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { Lang } from "../common/language-code";
import { langOrDefault } from "../common/lang";
import { ERROR_MESSAGES } from "../common/constants/error-messages";
import { resolvePublicMetaPixelId } from "../common/meta-pixel-id";
import { resolvePublicFbAppId } from "../common/platform-facebook-app";
import {
  COLLECTION_FOOTER_KEY,
  footerFallbackText,
  parseFooterFallback,
} from "./collection-footer-fallback";

function translatedName(
  rows: Array<{ lang: string; name: string }> | undefined,
  lang: string
): string | null {
  if (!rows?.length) return null;
  return rows.find((row) => row.lang === lang)?.name || rows.find((row) => row.lang === "hu")?.name || null;
}

function collectionScopeLabel(
  items: Array<{ regionName: string | null; townName: string | null }>
): string | null {
  const regions = [...new Set(items.map((item) => item.regionName).filter(Boolean))];
  const towns = [...new Set(items.map((item) => item.townName).filter(Boolean))];
  if (regions.length === 1 && towns.length === 1) return `${regions[0]}, ${towns[0]}`;
  if (regions.length === 1) return regions[0]!;
  return null;
}

function gallerySrc(images: unknown): string | null {
  if (!Array.isArray(images)) return null;
  for (const row of images) {
    if (row && typeof row === "object" && typeof (row as { src?: unknown }).src === "string") {
      const src = (row as { src: string }).src.trim();
      if (src) return src;
    }
  }
  return null;
}

/**
 * Public read API for curated collections of places and events.
 * Builds language-aware view models with per-item title/image overrides.
 */
@Injectable()
export class CollectionsService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeLang(lang: string): Lang {
    const normalized = lang.toLowerCase();
    if (normalized === "hu" || normalized === "en" || normalized === "de") {
      return normalized as Lang;
    }
    return Lang.hu; // Default fallback
  }

  /**
   * Resolves collection by domain or slug.
   * Priority: domain match > slug match
   */
  async resolveCollection(args: { domain?: string; slug?: string }) {
    const includeOptions = {
      translations: true,
      tags: {
        include: {
          tag: {
            include: {
              translations: { select: { lang: true, name: true } },
            },
          },
        },
      },
      items: {
        include: {
          place: {
            select: {
              id: true,
              siteId: true,
              townId: true,
              isActive: true,
              lat: true,
              lng: true,
              heroImage: true,
              cardImage: true,
              mapImage: true,
              translations: { select: { lang: true, name: true, shortDescription: true } },
              site: {
                select: {
                  slug: true,
                  translations: { select: { lang: true, name: true } },
                },
              },
              town: { select: { translations: { select: { lang: true, name: true } } } },
              galleries: {
                where: { isActive: true },
                orderBy: { updatedAt: "desc" as const },
                take: 1,
                select: { images: true },
              },
            },
          },
          event: {
            select: {
              id: true,
              siteId: true,
              isActive: true,
              lat: true,
              lng: true,
              heroImage: true,
              translations: { select: { lang: true, title: true, shortDescription: true } },
              site: {
                select: {
                  slug: true,
                  translations: { select: { lang: true, name: true } },
                },
              },
              place: {
                select: {
                  lat: true,
                  lng: true,
                  heroImage: true,
                  cardImage: true,
                  mapImage: true,
                  townId: true,
                  town: { select: { translations: { select: { lang: true, name: true } } } },
                },
              },
            },
          },
          translations: true,
        },
        orderBy: { order: "asc" as const },
      },
    };

    // Try domain first
    if (args.domain) {
      const collection = await this.prisma.collection.findUnique({
        where: { domain: args.domain },
        include: includeOptions,
      });

      if (collection && collection.isActive) {
        return collection;
      }
    }

    // Fallback to slug (current or a former slug after admin rename)
    if (args.slug) {
      const collection =
        (await this.prisma.collection.findUnique({
          where: { slug: args.slug },
          include: includeOptions,
        })) ||
        (await this.prisma.collection.findFirst({
          where: { formerSlugs: { has: args.slug }, isActive: true },
          include: includeOptions,
        }));

      if (collection && collection.isActive) {
        return collection;
      }
    }

    throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_COLLECTION);
  }

  /**
   * Language-specific public view for a collection (by domain or slug).
   *
   * Collection copy uses CollectionTranslation[lang], falling back to `hu`.
   * Each item displays override fields when set, otherwise the linked SiteTranslation.
   *
   * @param args.lang - Requested content language
   * @param args.domain - Custom hostname (checked before slug)
   * @param args.slug - Public collection slug
   * @returns Title, SEO, hero, and ordered items with display title/description/image
   */
  private async genericFooterLabel(lang: string): Promise<string> {
    const key = "public.collections.footerFallback";
    const rows = await this.prisma.uiMessage.findMany({
      where: { key, lang: { in: [lang, "hu"] } },
    });
    const exact = rows.find((row) => row.lang === lang)?.value.trim();
    if (exact) return exact;
    const hungarian = rows.find((row) => row.lang === "hu")?.value.trim();
    if (hungarian) return hungarian;
    const stored = await this.prisma.appSetting.findUnique({
      where: { key: COLLECTION_FOOTER_KEY },
    });
    return footerFallbackText(parseFooterFallback(stored?.value), lang);
  }

  async getCollectionView(args: { lang: string; domain?: string; slug?: string }) {
    const lang = this.normalizeLang(args.lang);
    const collection = await this.resolveCollection(args);

    // Get collection translation with fallback
    const collectionTranslation =
      collection.translations.find((t) => t.lang === lang) ||
      collection.translations.find((t) => t.lang === Lang.hu);

    if (!collectionTranslation) {
      throw new NotFoundException("Collection translation not found");
    }

    // Build items view model
    const contentIds = collection.items.flatMap((item) =>
      item.placeId ? [item.placeId] : item.eventId ? [item.eventId] : []
    );
    const townIds = collection.items.flatMap((item) => {
      const townId = item.place?.townId || item.event?.place.townId;
      return townId ? [townId] : [];
    });
    const slugRows = await this.prisma.slug.findMany({
      where: {
        entityId: { in: [...contentIds, ...townIds] },
        isActive: true,
        isPrimary: true,
      },
      select: { entityId: true, lang: true, slug: true },
    });
    const slugFor = (entityId: string) => {
      const rows = slugRows.filter((row) => row.entityId === entityId);
      return rows.find((row) => row.lang === lang)?.slug || rows[0]?.slug || null;
    };

    const items = collection.items.flatMap((item) => {
      const itemTranslation = item.translations.find((t) => t.lang === lang);
      const place = item.place;
      const event = item.event;
      if (!place && !event) return [];
      if (place && !place.isActive) return [];
      if (event && !event.isActive) return [];
      const contentTranslations = place
        ? place.translations
        : (event?.translations || []).map((row) => ({
            lang: row.lang,
            name: row.title,
            shortDescription: row.shortDescription,
          }));
      const contentTranslation =
        contentTranslations.find((t) => t.lang === lang) ||
        contentTranslations.find((t) => t.lang === Lang.hu);
      const entityId = place?.id || event?.id || "";
      const townId = place?.townId || event?.place.townId || "";
      const title =
        itemTranslation?.titleOverride ??
        contentTranslation?.name ??
        (place ? "Place" : "Event");
      const description =
        itemTranslation?.descriptionOverride ?? contentTranslation?.shortDescription ?? null;
      const image =
        itemTranslation?.imageOverride ||
        place?.cardImage ||
        place?.heroImage ||
        place?.mapImage ||
        gallerySrc(place?.galleries?.[0]?.images) ||
        event?.heroImage ||
        event?.place.cardImage ||
        event?.place.heroImage ||
        event?.place.mapImage ||
        null;
      const lat = place?.lat ?? event?.lat ?? event?.place.lat ?? null;
      const lng = place?.lng ?? event?.lng ?? event?.place.lng ?? null;
      return [
        {
          id: item.id,
          kind: place ? "place" : "event",
          siteId: place?.siteId || event?.siteId || "",
          siteSlug: place?.site.slug || event?.site.slug || "",
          regionName: translatedName(place?.site.translations || event?.site.translations, lang),
          townName: translatedName(place?.town.translations || event?.place.town.translations, lang),
          contentSlug: slugFor(entityId),
          townSlug: townId ? slugFor(townId) : null,
          order: item.order,
          isHighlighted: item.isHighlighted,
          title,
          description,
          image,
          lat,
          lng,
        },
      ];
    });

    const requestedSlug = args.slug || null;
    const needsRedirect = Boolean(
      requestedSlug && requestedSlug !== collection.slug && !args.domain
    );

    const tags = (collection.tags || [])
      .map((row) => translatedName(row.tag?.translations, lang))
      .filter((name): name is string => Boolean(name));

    return {
      id: collection.id,
      slug: collection.slug,
      domain: collection.domain,
      isCrawlable: collection.isCrawlable,
      metaPixelId: await resolvePublicMetaPixelId(this.prisma, collection.metaPixelId),
      fbAppId: await resolvePublicFbAppId(this.prisma, collection.fbAppId),
      title: collectionTranslation.title,
      description: collectionTranslation.description ?? null,
      heroImage: collectionTranslation.heroImage ?? null,
      tags,
      needsRedirect,
      // Keep seo* null when unset so CSR/SSR can cascade from title / description / hero.
      seo: {
        title: collectionTranslation.seoTitle ?? null,
        description: collectionTranslation.seoDescription ?? null,
        image: collectionTranslation.seoImage ?? null,
        keywords: collectionTranslation.seoKeywords ?? [],
      },
      items,
      scopeLabel:
        collectionScopeLabel(items) || (await this.genericFooterLabel(lang)),
    };
  }

  /**
   * Curator chips for town/region list headers.
   * Town pages: town-scoped lists first; if none, fall back to the region.
   * Region pages: region-scoped lists. Always at most 2, shuffled with a
   * daily seed so SSR and CSR agree for the day.
   */
  async listForExplore(args: {
    lang: Lang;
    siteSlug: string;
    townSlug?: string | null;
    /** Omit the list the visitor is already on (self-chip). */
    excludeSlug?: string | null;
    /** Hide curator chips that cover this town + category filter. */
    excludeTownSlug?: string | null;
    excludeCategoryKeys?: string[] | null;
  }) {
    const lang = langOrDefault(args.lang);
    const site = await this.prisma.site.findFirst({
      where: { slug: args.siteSlug, isActive: true },
      select: { id: true },
    });
    if (!site) return [];
    const townSlug = String(args.townSlug || "").trim();
    let townId: string | undefined;
    if (townSlug) {
      const town = await this.prisma.slug.findFirst({
        where: {
          siteId: site.id,
          slug: townSlug,
          entityType: SlugEntityType.town,
          isActive: true,
        },
        select: { entityId: true },
      });
      if (!town) return [];
      townId = town.entityId;
    }

    const categoryKey = (name: string | null | undefined) =>
      String(name || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-");

    const mapRows = async (
      rows: Array<{
        id: string;
        slug: string;
        translations: Array<{ lang: string; title: string }>;
      }>
    ) => {
      if (!rows.length) return [] as Array<{
        slug: string;
        title: string;
        townSlugs: string[];
        categoryKeys: string[];
      }>;

      const collectionIds = rows.map((row) => row.id);
      const itemRows = await this.prisma.collectionItem.findMany({
        where: {
          collectionId: { in: collectionIds },
          place: { isActive: true, siteId: site.id },
        },
        select: {
          collectionId: true,
          place: {
            select: {
              townId: true,
              category: {
                select: {
                  translations: {
                    where: { lang: { in: [lang, "hu"] } },
                    select: { lang: true, name: true },
                  },
                },
              },
            },
          },
        },
      });

      const townIds = [
        ...new Set(
          itemRows
            .map((item) => item.place?.townId)
            .filter((id): id is string => Boolean(id))
        ),
      ];
      const townSlugRows = townIds.length
        ? await this.prisma.slug.findMany({
            where: {
              entityId: { in: townIds },
              entityType: SlugEntityType.town,
              isActive: true,
              isPrimary: true,
            },
            select: { entityId: true, lang: true, slug: true },
          })
        : [];
      const townSlugFor = (entityId: string) => {
        const matches = townSlugRows.filter((row) => row.entityId === entityId);
        return (
          matches.find((row) => row.lang === lang)?.slug ||
          matches.find((row) => row.lang === "hu")?.slug ||
          matches[0]?.slug ||
          ""
        );
      };

      const topicByCollection = new Map<
        string,
        { townSlugs: Set<string>; categoryKeys: Set<string> }
      >();
      for (const item of itemRows) {
        const bucket =
          topicByCollection.get(item.collectionId) ||
          (() => {
            const next = { townSlugs: new Set<string>(), categoryKeys: new Set<string>() };
            topicByCollection.set(item.collectionId, next);
            return next;
          })();
        const town = item.place?.townId ? townSlugFor(item.place.townId) : "";
        if (town) bucket.townSlugs.add(town);
        const catRows = item.place?.category?.translations || [];
        const catName =
          catRows.find((row) => row.lang === lang)?.name ||
          catRows.find((row) => row.lang === "hu")?.name ||
          "";
        const key = categoryKey(catName);
        if (key) bucket.categoryKeys.add(key);
      }

      return rows
        .map((row) => {
          const title =
            row.translations.find((item) => item.lang === lang)?.title ||
            row.translations.find((item) => item.lang === "hu")?.title ||
            row.slug;
          const topic = topicByCollection.get(row.id);
          return {
            slug: row.slug,
            title,
            townSlugs: [...(topic?.townSlugs || [])],
            categoryKeys: [...(topic?.categoryKeys || [])],
          };
        })
        .filter((row) => row.slug && row.title);
    };

    const query = (scopedTownId?: string) =>
      this.prisma.collection.findMany({
        where: {
          isActive: true,
          items: {
            some: {
              place: {
                siteId: site.id,
                isActive: true,
                ...(scopedTownId ? { townId: scopedTownId } : {}),
              },
            },
          },
        },
        orderBy: [{ order: "asc" }, { slug: "asc" }],
        take: 24,
        select: {
          id: true,
          slug: true,
          translations: {
            where: { lang: { in: [lang, "hu"] } },
            select: { lang: true, title: true },
          },
        },
      });

    let items = await mapRows(await query(townId));
    // Town list with no town-scoped curator pages → regional chips.
    if (townId && items.length === 0) {
      items = await mapRows(await query());
    }

    const exclude = String(args.excludeSlug || "").trim();
    const excludeTown = String(args.excludeTownSlug || "").trim().toLowerCase();
    const excludeCategories = (args.excludeCategoryKeys || [])
      .map((item) => categoryKey(item))
      .filter(Boolean);
    let pool = exclude ? items.filter((item) => item.slug !== exclude) : items;
    // Drop curator lists that are the same town+category topic as the open filter.
    if (excludeTown && excludeCategories.length) {
      pool = pool.filter((item) => {
        const townHit = item.townSlugs.some((slug) => slug.toLowerCase() === excludeTown);
        if (!townHit) return true;
        const categoryHit = item.categoryKeys.some((key) =>
          excludeCategories.includes(categoryKey(key))
        );
        return !categoryHit;
      });
    }
    const day = new Date().toISOString().slice(0, 10);
    return pickExploreChips(
      pool,
      2,
      `${args.siteSlug}:${townSlug || ""}:${exclude}:${excludeTown}:${excludeCategories.join(",")}:${day}`
    );
  }
}

/** Deterministic Fisher–Yates pick so SSR/CSR share the same chips for a day. */
function pickExploreChips<T extends { slug: string }>(
  items: T[],
  limit: number,
  seed: string
): T[] {
  if (items.length <= limit) return items;
  const pool = [...items];
  let state = 0;
  for (let i = 0; i < seed.length; i++) state = (state * 31 + seed.charCodeAt(i)) >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, limit);
}

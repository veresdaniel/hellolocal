import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { allowsCrawl } from "../seo/crawlability";
import { CrawlabilityService } from "../seo/crawlability.service";
import { SlugEntityType } from "@prisma/client";
import { Lang } from "../common/language-code";
import { requireLang } from "../common/lang";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { SiteKeyResolverService } from "../site/site-key-resolver.service";
import { assignMissingSlugs, fallbackSlug } from "../slug/slug.helper";
import { resolveGaMeasurementId } from "../common/ga-measurement-id";
import { resolvePublicMetaPixelId } from "../common/meta-pixel-id";
import { resolvePublicFbAppId } from "../common/platform-facebook-app";
import { SlugResolverService } from "../slug/slug-resolver.service";
import { ERROR_MESSAGES } from "../common/constants/error-messages";
import {
  isOwnerAccountPubliclyVisible,
  placeOwnerPubliclyVisible,
} from "../common/owner-visibility";

type ListArgs = {
  lang: string;
  /** Optional public site key from the URL (multi-site). */
  siteKey?: string;
  /** Category name or ID; multiple values use OR. */
  category?: string | string[];
  /** Price band name or ID; multiple values use OR. */
  priceBand?: string | string[];
  /** Filter by public town slug. */
  town?: string;
  /** Free-text search over place names. */
  q?: string;
  kind?: "place" | "service" | "all";
  /** Max results (typically 1–200). */
  limit: number;
  offset: number;
};

/**
 * Public place list/detail for a resolved site: filters, slugs, SEO, and related entities.
 */
@Injectable()
export class PlacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly siteResolver: SiteKeyResolverService,
    private readonly slugResolver: SlugResolverService,
    private readonly crawlability: CrawlabilityService
  ) {}

  /**
   * Lists places with optional filtering by category, town, and search query.
   * Returns places with their canonical slugs and related data.
   */
  async list(args: ListArgs) {
    const lang = requireLang(args.lang);

    // Step 1: Resolve site (either default or from siteKey parameter)
    // This determines which site's data we're querying
    const site = await this.siteResolver.resolve({ lang, siteKey: args.siteKey });

    // Step 2: Build Prisma where clause for filtering places
    const baseWhere: Prisma.PlaceWhereInput = {
      siteId: site.siteId,
      isActive: true, // Only return active places
      AND: [placeOwnerPubliclyVisible()],
    };

    // Collect category and price band IDs for OR logic
    const categoryIds: string[] = [];
    const priceBandIds: string[] = [];

    // Resolve categories if provided (OR logic - any of the selected categories)
    // Batch query optimization: fetch all categories in one query instead of one-by-one
    if (args.category && args.category.length > 0) {
      const categoryNames = Array.isArray(args.category) ? args.category : [args.category];
      const trimmedNames = categoryNames
        .map((name) => name.trim())
        .filter((name) => name.length > 0);

      if (trimmedNames.length > 0) {
        // First, try exact name matches (batch query)
        const exactMatchCategories = await this.prisma.category.findMany({
          where: {
            OR: [{ siteId: site.siteId }, { siteId: null }],
            isActive: true,
            translations: {
              some: {
                lang: site.lang,
                name: { in: trimmedNames, mode: "insensitive" },
              },
            },
          },
          select: {
            id: true,
            translations: { where: { lang: site.lang }, select: { name: true } },
          },
        });

        // Map found categories by name (case-insensitive)
        const foundCategoryNames = new Set(
          exactMatchCategories.flatMap((cat) => cat.translations.map((t) => t.name.toLowerCase()))
        );
        const missingNames = trimmedNames.filter(
          (name) => !foundCategoryNames.has(name.toLowerCase())
        );

        // Add found category IDs
        exactMatchCategories.forEach((cat) => categoryIds.push(cat.id));

        // For missing names, try partial matches (contains) as fallback (batch query)
        if (missingNames.length > 0) {
          const partialMatchCategories = await this.prisma.category.findMany({
            where: {
              OR: [{ siteId: site.siteId }, { siteId: null }],
              isActive: true,
              translations: {
                some: {
                  lang: site.lang,
                  OR: missingNames.map((name) => ({
                    name: { contains: name, mode: "insensitive" },
                  })),
                },
              },
            },
            select: { id: true },
            distinct: ["id"], // Avoid duplicates
          });

          partialMatchCategories.forEach((cat) => {
            if (!categoryIds.includes(cat.id)) {
              categoryIds.push(cat.id);
            }
          });
        }
      }
    }

    // Resolve price bands if provided (OR logic - any of the selected price bands)
    // Batch query optimization: fetch all price bands in one query instead of one-by-one
    if (args.priceBand && args.priceBand.length > 0) {
      const priceBandParams = Array.isArray(args.priceBand) ? args.priceBand : [args.priceBand];
      const trimmedParams = priceBandParams
        .map((param) => param.trim())
        .filter((param) => param.length > 0);

      // Separate CUIDs (IDs) from names
      const potentialIds: string[] = [];
      const names: string[] = [];

      trimmedParams.forEach((param) => {
        // CUIDs are typically 25 characters long and start with 'c'
        if (param.length === 25 && param.startsWith("c")) {
          potentialIds.push(param);
        } else {
          names.push(param);
        }
      });

      // Batch query for IDs
      if (potentialIds.length > 0) {
        const priceBandsById = await this.prisma.priceBand.findMany({
          where: {
            id: { in: potentialIds },
            siteId: site.siteId,
            isActive: true,
          },
          select: { id: true },
        });
        priceBandsById.forEach((pb) => priceBandIds.push(pb.id));
      }

      // Batch query for names (exact match first)
      if (names.length > 0) {
        const exactMatchPriceBands = await this.prisma.priceBand.findMany({
          where: {
            siteId: site.siteId,
            isActive: true,
            translations: {
              some: {
                lang: site.lang,
                name: { in: names, mode: "insensitive" },
              },
            },
          },
          select: {
            id: true,
            translations: { where: { lang: site.lang }, select: { name: true } },
          },
        });

        // Map found price bands by name (case-insensitive)
        const foundNames = new Set(
          exactMatchPriceBands.flatMap((pb) => pb.translations.map((t) => t.name.toLowerCase()))
        );
        const missingNames = names.filter((name) => !foundNames.has(name.toLowerCase()));

        // Add found price band IDs
        exactMatchPriceBands.forEach((pb) => {
          if (!priceBandIds.includes(pb.id)) {
            priceBandIds.push(pb.id);
          }
        });

        // For missing names, try partial matches (contains) as fallback (batch query)
        if (missingNames.length > 0) {
          const partialMatchPriceBands = await this.prisma.priceBand.findMany({
            where: {
              siteId: site.siteId,
              isActive: true,
              translations: {
                some: {
                  lang: site.lang,
                  OR: missingNames.map((name) => ({
                    name: { contains: name, mode: "insensitive" },
                  })),
                },
              },
            },
            select: { id: true },
            distinct: ["id"], // Avoid duplicates
          });

          partialMatchPriceBands.forEach((pb) => {
            if (!priceBandIds.includes(pb.id)) {
              priceBandIds.push(pb.id);
            }
          });
        }
      }
    }

    // Build where clause with OR logic between categories and price bands
    // If both are selected, place must match ANY category OR ANY price band
    const where: Prisma.PlaceWhereInput = {
      ...baseWhere,
    };

    if (categoryIds.length > 0 && priceBandIds.length > 0) {
      // OR logic: match any category OR any price band
      where.OR = [{ categoryId: { in: categoryIds } }, { priceBandId: { in: priceBandIds } }];
    } else if (categoryIds.length > 0) {
      // Only categories selected
      where.categoryId = { in: categoryIds };
    } else if (priceBandIds.length > 0) {
      // Only price bands selected
      where.priceBandId = { in: priceBandIds };
    }

    // Step 3: Filter by town if provided
    // The town parameter is a public slug, which we need to resolve to a townId
    if (args.town) {
      const townResolved = await this.slugResolver.resolve({
        siteId: site.siteId,
        lang: site.lang,
        slug: args.town,
      });

      // Verify that the slug actually points to a town entity
      if (townResolved.entityType !== SlugEntityType.town) {
        throw new BadRequestException(`Unsupported town slug: ${args.town}`);
      }

      where.townId = townResolved.entityId;
    }

    if (args.kind === "service") {
      where.category = { kind: "service" };
    } else if (args.kind !== "all") {
      where.category = { kind: "place" };
    }

    // Filter by search query (searches in place names)
    if (args.q) {
      // NestJS automatically decodes URL parameters
      const searchQuery = args.q.trim();
      where.translations = {
        some: {
          lang: site.lang,
          name: { contains: searchQuery, mode: "insensitive" },
        },
      };
    }

    // Step 4: Fetch places from database
    // Note: Places don't have slugs directly - slugs are stored in a separate Slug table
    const places = await this.prisma.place.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { isFeatured: "desc" }, { updatedAt: "desc" }],
      take: Math.min(Math.max(args.limit, 1), 200), // Enforce limit between 1-200
      skip: Math.max(args.offset, 0), // Ensure non-negative offset
      include: {
        // Slug is loaded separately; translations feed the list-card town tag.
        town: { select: { id: true, translations: true } },
        category: {
          include: {
            translations: true, // Get all translations for fallback
          },
        },
        parentPlace: { include: { translations: true } },
        priceBand: {
          include: {
            translations: true, // Get all translations for fallback (id is automatically included)
          },
        },
        tags: {
          where: { tag: { isActive: true } },
          include: {
            tag: {
              include: {
                translations: true, // Get all translations for fallback
              },
            },
          },
        },
        translations: true, // Get all translations for fallback
        openingHours: {
          orderBy: { dayOfWeek: "asc" },
        },
        galleries: {
          where: { isActive: true },
        },
      },
    });

    // Step 5: Load canonical place slugs in a single database round-trip
    // This is more efficient than fetching slugs one-by-one
    const placeIds = places.map((p) => p.id);

    // First try to get slugs in the requested language
    const placeSlugs = await this.prisma.slug.findMany({
      where: {
        siteId: site.siteId,
        lang: site.lang,
        entityType: SlugEntityType.place,
        entityId: { in: placeIds },
        isPrimary: true, // Only get the primary (canonical) slug
        isActive: true,
      },
      select: { entityId: true, slug: true, lang: true },
    });

    // Create a map for O(1) lookup: placeId -> slug
    const placeSlugById = new Map(placeSlugs.map((s) => [s.entityId, s.slug]));

    // If requested language is not Hungarian, fetch Hungarian slugs as fallback for missing ones
    if (site.lang !== Lang.hu) {
      const missingPlaceIds = placeIds.filter((id) => !placeSlugById.has(id));
      if (missingPlaceIds.length > 0) {
        const fallbackSlugs = await this.prisma.slug.findMany({
          where: {
            siteId: site.siteId,
            lang: Lang.hu, // Fallback to Hungarian
            entityType: SlugEntityType.place,
            entityId: { in: missingPlaceIds },
            isPrimary: true,
            isActive: true,
          },
          select: { entityId: true, slug: true },
        });
        // Add fallback slugs to the map
        assignMissingSlugs(placeSlugById, fallbackSlugs);
      }
    }

    const stillMissingPlaceIds = placeIds.filter((id) => !placeSlugById.has(id));
    if (stillMissingPlaceIds.length > 0) {
      const anySlugs = await this.prisma.slug.findMany({
        where: {
          siteId: site.siteId,
          entityType: SlugEntityType.place,
          entityId: { in: stillMissingPlaceIds },
          isPrimary: true,
          isActive: true,
        },
        select: { entityId: true, slug: true },
      });
      assignMissingSlugs(placeSlugById, anySlugs);
    }

    // Step 6: Load canonical town slugs (if needed for the list response)
    const townIds = Array.from(
      new Set(
        places.map((p) => p.town?.id).filter((id): id is string => id !== null && id !== undefined)
      )
    );
    const townSlugs = townIds.length
      ? await this.prisma.slug.findMany({
          where: {
            siteId: site.siteId,
            lang: site.lang,
            entityType: SlugEntityType.town,
            entityId: { in: townIds },
            isPrimary: true,
            isActive: true,
          },
          select: { entityId: true, slug: true },
        })
      : [];
    const townSlugById = new Map(townSlugs.map((s) => [s.entityId, s.slug]));

    // Fallback to Hungarian for missing town slugs
    if (site.lang !== Lang.hu && townIds.length > 0) {
      const missingTownIds = townIds.filter((id) => !townSlugById.has(id));
      if (missingTownIds.length > 0) {
        const fallbackTownSlugs = await this.prisma.slug.findMany({
          where: {
            siteId: site.siteId,
            lang: Lang.hu,
            entityType: SlugEntityType.town,
            entityId: { in: missingTownIds },
            isPrimary: true,
            isActive: true,
          },
          select: { entityId: true, slug: true },
        });
        assignMissingSlugs(townSlugById, fallbackTownSlugs);
      }
    }

    const stillMissingTownIds = townIds.filter((id) => !townSlugById.has(id));
    if (stillMissingTownIds.length > 0) {
      const anyTownSlugs = await this.prisma.slug.findMany({
        where: {
          siteId: site.siteId,
          entityType: SlugEntityType.town,
          entityId: { in: stillMissingTownIds },
          isPrimary: true,
          isActive: true,
        },
        select: { entityId: true, slug: true },
      });
      assignMissingSlugs(townSlugById, anyTownSlugs);
    }

    // Helper function to get translation with fallback to Hungarian
    const getTranslation = (
      translations: Array<{ lang: Lang; [key: string]: any }>,
      field: string
    ) => {
      const requested = translations.find((t) => t.lang === site.lang);
      const hungarian = translations.find((t) => t.lang === "hu");
      const translation = requested || hungarian || translations[0];
      return translation?.[field] ?? null;
    };

    const globalOn = await this.crawlability.isGlobalOn();

    // Map places to response format with slugs attached
    return places.map((p) => {
      const canonicalPlaceSlug = placeSlugById.get(p.id) ?? null;
      const canonicalTownSlug = p.town?.id ? (townSlugById.get(p.town.id) ?? null) : null;

      // Extract category name with fallback to Hungarian
      const categoryName = p.category?.translations
        ? getTranslation(p.category.translations, "name")
        : null;
      const categoryColor = p.category?.color ?? null;

      // Extract price band name and ID with fallback to Hungarian
      const priceBandName = p.priceBand?.translations
        ? getTranslation(p.priceBand.translations, "name")
        : null;
      const priceBandId = p.priceBand?.id ?? null;

      // Extract tag names with fallback to Hungarian
      const tagNames = p.tags
        .map((pt: { tag: { translations: Array<{ lang: Lang; name: string }> } }) => {
          if (!pt.tag?.translations) return null;
          return getTranslation(pt.tag.translations, "name");
        })
        .filter((name: string | null): name is string => name !== null);

      // Get place translation with fallback to Hungarian
      const placeTranslation =
        p.translations.find((t) => t.lang === site.lang) ||
        p.translations.find((t) => t.lang === "hu");

      // Extract all images from galleries and combine into a single array
      const galleryImages = (p.galleries || []).flatMap((gallery: any) => {
        try {
          const images =
            typeof gallery.images === "string" ? JSON.parse(gallery.images) : gallery.images;
          return Array.isArray(images) ? images : [];
        } catch {
          return [];
        }
      });

      return {
        id: p.id,
        slug: canonicalPlaceSlug, // Public slug comes from the Slug table
        siteKey: site.canonicalSiteKey ?? null,
        townSlug: canonicalTownSlug,
        townName: p.town?.translations
          ? getTranslation(p.town.translations, "name")
          : null,
        category: categoryName,
        categoryColor: categoryColor,
        categoryKind: p.category?.kind ?? "place",
        parentPlaceId: p.parentPlaceId ?? null,
        parentPlaceName: p.parentPlace?.translations
          ? getTranslation(p.parentPlace.translations, "name")
          : null,
        name: placeTranslation?.name ?? "(missing translation)",
        shortDescription: placeTranslation?.shortDescription ?? null, // HTML - for list view cards
        description: placeTranslation?.description ?? null,
        heroImage: p.heroImage ?? null,
        cardImage: p.cardImage ?? null,
        mapImage: p.mapImage ?? null,
        gallery: galleryImages,
        location: { lat: p.lat ?? null, lng: p.lng ?? null },
        priceBand: priceBandName,
        priceBandId: priceBandId,
        tags: tagNames,
        rating: { avg: p.ratingAvg ?? null, count: p.ratingCount ?? null },
        seo: {
          title: placeTranslation?.seoTitle ?? null,
          description: placeTranslation?.seoDescription ?? null,
          image: placeTranslation?.seoImage ?? null,
          keywords: placeTranslation?.seoKeywords ?? [],
          indexable: allowsCrawl(globalOn, p.isCrawlable),
        },
      };
    });
  }

  /**
   * Gets a single place by its public slug.
   * Uses resolve → by-id pattern for consistency.
   * Returns full place details including contact information and SEO data.
   */
  async detail(args: { lang: string; siteKey?: string; slug: string }) {
    const lang = requireLang(args.lang);

    // Step 1: Resolve site (either default or from siteKey parameter)
    const site = await this.siteResolver.resolve({ lang, siteKey: args.siteKey });

    // Step 2: Resolve slug to get the placeId
    // The slug is a public-facing URL slug that maps to a place entity
    const r = await this.slugResolver.resolve({
      siteId: site.siteId,
      lang: site.lang,
      slug: args.slug,
    });

    // Verify that the slug actually points to a place entity (not a town, page, etc.)
    if (r.entityType !== SlugEntityType.place) {
      throw new NotFoundException("Not a place slug");
    }

    // Step 3: Fetch place by ID using detailById (reuse logic, avoid duplication)
    const placeData = await this.detailById({
      lang: args.lang,
      siteKey: args.siteKey,
      placeId: r.entityId,
    });

    // Override slug and redirect info from resolution
    return {
      ...placeData,
      slug: r.canonicalSlug,
      redirected: r.redirected,
      siteRedirected: site.redirected,
    };
  }

  /** Active child “local service” places under a parent place, with primary slugs. */
  private async localServices(siteId: string, lang: Lang, placeId: string) {
    const rows = await this.prisma.place.findMany({
      where: {
        siteId,
        parentPlaceId: placeId,
        isActive: true,
        AND: [placeOwnerPubliclyVisible()],
      },
      include: {
        translations: true,
        category: { include: { translations: true } },
      },
      orderBy: { updatedAt: "desc" },
    });
    if (rows.length === 0) return [];
    const slugs = await this.prisma.slug.findMany({
      where: {
        siteId,
        lang,
        entityType: SlugEntityType.place,
        entityId: { in: rows.map((row) => row.id) },
        isPrimary: true,
        isActive: true,
      },
      select: { entityId: true, slug: true },
    });
    const slugById = new Map(slugs.map((row) => [row.entityId, row.slug]));
    return rows.map((row) => {
      const copy = row.translations.find((item) => item.lang === lang) || row.translations.find((item) => item.lang === Lang.hu);
      const category =
        row.category?.translations.find((item) => item.lang === lang) ||
        row.category?.translations.find((item) => item.lang === Lang.hu);
      return {
        id: row.id,
        slug: slugById.get(row.id) || null,
        name: copy?.name || "",
        category: category?.name || null,
      };
    });
  }

  /**
   * Full place detail by stable entity ID (after slug resolution).
   * Includes contact, SEO, gallery hooks, and child local services.
   */
  async detailById(args: { lang: string; siteKey?: string; placeId: string }) {
    const lang = requireLang(args.lang);

    // Step 1: Resolve site (either default or from siteKey parameter)
    const site = await this.siteResolver.resolve({ lang, siteKey: args.siteKey });

    // Step 2: Fetch place by ID with related data
    const place = await this.prisma.place.findUnique({
      where: { id: args.placeId },
      include: {
        owner: { select: { isActive: true, role: true } },
        town: {
          select: {
            id: true,
            gaMeasurementId: true,
            metaPixelId: true,
            fbAppId: true,
            translations: { select: { lang: true, name: true } },
          },
        },
        site: { select: { gaMeasurementId: true, metaPixelId: true, fbAppId: true } },
        category: {
          include: {
            translations: true, // Get all translations for fallback
          },
        },
        parentPlace: { include: { translations: true } },
        priceBand: {
          include: {
            translations: true, // Get all translations for fallback (id is automatically included)
          },
        },
        tags: {
          where: { tag: { isActive: true } },
          include: {
            tag: {
              include: {
                translations: true, // Get all translations for fallback
              },
            },
          },
        },
        translations: true, // Get all translations for fallback
        openingHours: {
          orderBy: { dayOfWeek: "asc" },
        },
        galleries: true,
      },
    });

    if (
      !place ||
      !place.isActive ||
      place.siteId !== site.siteId ||
      !isOwnerAccountPubliclyVisible(place.owner)
    ) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_PLACE);
    }

    // Step 3: Get canonical slug for this place
    const canonicalSlugRecord = await this.prisma.slug.findFirst({
      where: {
        siteId: site.siteId,
        lang: site.lang,
        entityType: SlugEntityType.place,
        entityId: args.placeId,
        isPrimary: true,
        isActive: true,
      },
      select: { slug: true },
    });

    const canonicalSlug = fallbackSlug(canonicalSlugRecord?.slug, args.placeId) ?? args.placeId;

    // Step 4: Get town public slug (if place belongs to a town)
    const townSlug = place.town?.id
      ? ((
          await this.prisma.slug.findFirst({
            where: {
              siteId: site.siteId,
              lang: site.lang,
              entityType: SlugEntityType.town,
              entityId: place.town.id,
              isPrimary: true,
              isActive: true,
            },
            select: { slug: true },
          })
        )?.slug ?? null)
      : null;

    // Helper function to get translation with fallback to Hungarian
    const getTranslation = (
      translations: Array<{ lang: Lang; [key: string]: any }>,
      field: string
    ) => {
      const requested = translations.find((t) => t.lang === site.lang);
      const hungarian = translations.find((t) => t.lang === "hu");
      const translation = requested || hungarian || translations[0];
      return translation?.[field] ?? null;
    };

    // Get place translation with fallback to Hungarian
    const placeTranslation =
      place.translations.find((t) => t.lang === site.lang) ||
      place.translations.find((t) => t.lang === "hu");

    // Extract category name with fallback to Hungarian
    const categoryName = place.category?.translations
      ? getTranslation(place.category.translations, "name")
      : null;
    const categoryColor = place.category?.color ?? null;

    // Extract price band name with fallback to Hungarian
    const priceBandName = place.priceBand?.translations
      ? getTranslation(place.priceBand.translations, "name")
      : null;

    // Extract tag names with fallback to Hungarian
    const tagNames = place.tags
      .map((pt: { tag: { translations: Array<{ lang: Lang; name: string }> } }) => {
        if (!pt.tag?.translations) return null;
        return getTranslation(pt.tag.translations, "name");
      })
      .filter((name: string | null): name is string => name !== null);

    return {
      categoryKind: place.category?.kind ?? "place",
      parentPlaceId: place.parentPlaceId ?? null,
      parentPlaceName: place.parentPlace?.translations
        ? getTranslation(place.parentPlace.translations, "name")
        : null,
      services: await this.localServices(site.siteId, site.lang, place.id),
      id: place.id,
      slug: canonicalSlug, // canonical place slug
      redirected: false, // No redirect when fetching by ID
      siteKey: site.canonicalSiteKey ?? null,
      siteRedirected: site.redirected,
      townSlug,
      townName: place.town?.translations
        ? getTranslation(place.town.translations, "name")
        : null,
      category: categoryName,
      categoryColor: categoryColor,
      name: placeTranslation?.name ?? "(missing translation)",
      shortDescription: placeTranslation?.shortDescription ?? null,
      description: placeTranslation?.description ?? null,
      heroImage: place.heroImage ?? null,
      cardImage: place.cardImage ?? null,
      mapImage: place.mapImage ?? null,
      location: { lat: place.lat ?? null, lng: place.lng ?? null },
      contact: {
        phone: placeTranslation?.phone ?? null,
        email: placeTranslation?.email ?? null,
        website: placeTranslation?.website ?? null,
        address: placeTranslation?.address ?? null,
      },
      openingHours:
        place.openingHours?.map((oh) => ({
          dayOfWeek: oh.dayOfWeek,
          isClosed: oh.isClosed,
          openTime: oh.openTime,
          closeTime: oh.closeTime,
        })) ?? null,
      accessibility: placeTranslation?.accessibility ?? null,
      priceBand: priceBandName,
      tags: tagNames,
      extras: place.extras ?? null,
      rating: { avg: place.ratingAvg ?? null, count: place.ratingCount ?? null },
      // Most specific GA wins: Place > Town > Site (no platform fallback on site routes).
      gaMeasurementId: resolveGaMeasurementId(
        place.gaMeasurementId,
        place.town?.gaMeasurementId,
        place.site?.gaMeasurementId
      ),
      metaPixelId: await resolvePublicMetaPixelId(
        this.prisma,
        place.metaPixelId,
        place.town?.metaPixelId,
        place.site?.metaPixelId
      ),
      fbAppId: await resolvePublicFbAppId(
        this.prisma,
        place.fbAppId,
        place.town?.fbAppId,
        place.site?.fbAppId
      ),
      seo: {
        title: placeTranslation?.seoTitle ?? null,
        description: placeTranslation?.seoDescription
          ? placeTranslation.seoDescription
              .replace(/<[^>]*>/g, " ")
              .replace(/\s+/g, " ")
              .trim()
          : null,
        image: placeTranslation?.seoImage ?? null,
        keywords: placeTranslation?.seoKeywords ?? [],
        indexable: await this.crawlability.allows(place.isCrawlable),
      },
      hasPriceList: false, // Will be set by controller using PlacesPriceListService
    };
  }
}

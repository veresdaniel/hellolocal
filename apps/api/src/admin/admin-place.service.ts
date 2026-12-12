import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import {
  Prisma,
  SlugEntityType,
  UserRole,
  SiteRole,
  PlaceRole,
  PlacePlan,
  SitePlan,
} from "@prisma/client";
import { Lang, normalizeLanguageList } from "../common/language-code";
import { generateSlug } from "../slug/slug.helper";
import { RbacService } from "../auth/rbac.service";
import { canEditCopy, placeCopyChanged } from "../auth/copy-access";
import { isMissingColumn } from "../common/prisma-column";
import {
  canAddImage,
  canBeFeatured,
  type PlacePlan as PlacePlanType,
} from "../config/place-limits.config";
import {
  canHaveFeaturedPlaces,
  canAddFeaturedPlace,
  getSiteLimits,
  type SitePlanType,
} from "../config/site-limits.config";
import { PlaceUpsellService } from "../entitlements/place-upsell.service";
import { EntitlementsService } from "../entitlements/entitlements.service";
import { assertHostnameAvailable } from "../common/assert-hostname-available";
import { domainLanguage } from "../common/domain-lang";
import { normalizeGtmContainerId } from "../common/gtm-container-id";
import { metaPixelOrThrow } from "../common/meta-pixel-id";
import { fbAppIdOrThrow, fbAppSecretOrThrow } from "../common/fb-app-id";
import { assertSiteAllowsCustomDomain } from "../entitlements/assert-custom-domain-allowed";
import { alphabeticalInsertIndex, pickDisplayName } from "./alphabetical-sort";
import { SitemapService } from "../seo/sitemap.service";
import { ERROR_MESSAGES } from "../common/constants/error-messages";

export interface OpeningHoursDto {
  dayOfWeek: number; // 0 = Monday, 1 = Tuesday, ..., 6 = Sunday
  isClosed: boolean;
  openTime?: string | null; // Format: "HH:mm"
  closeTime?: string | null; // Format: "HH:mm"
}

export interface CreatePlaceDto {
  siteId: string;
  townId: string;
  categoryId: string;
  parentPlaceId?: string | null;
  priceBandId?: string | null;
  tagIds?: string[];
  ownerId?: string | null;
  openingHours?: OpeningHoursDto[]; // New: structured opening hours
  /** Optional custom hostname for this place. */
  customDomain?: string | null;
  faviconUrl?: string | null;
  /** Language this hostname opens in. Ignored when customDomain is empty. */
  domainLang?: string | null;
  /** GTM container ID (GTM-…). Empty string or null disables on this custom domain. */
  gtmContainerId?: string | null;
  /** Meta Pixel ID. Empty clears it so the place inherits the town or region. */
  metaPixelId?: string | null;
  fbAppId?: string | null;
  fbAppSecret?: string | null;
  translations: Array<{
    lang: Lang;
    name: string;
    slug?: string | null; // Optional custom slug, if not provided, will be generated from name
    shortDescription?: string | null; // HTML - for list view cards
    description?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    accessibility?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    seoImage?: string | null;
    seoKeywords?: string[];
  }>;
  isActive?: boolean;
  isCrawlable?: boolean;
  hasPriceList?: boolean;
  heroImage?: string | null;
  cardImage?: string | null;
  mapImage?: string | null;
  lat?: number | string | null; // Can be string from HTTP requests
  lng?: number | string | null; // Can be string from HTTP requests
  ratingAvg?: number | null;
  ratingCount?: number | null;
  extras?: any;
  plan?: PlacePlan;
  isFeatured?: boolean;
  featuredUntil?: Date | string | null;
  galleryLimitOverride?: number | null;
}

export interface UpdatePlaceDto {
  townId?: string;
  categoryId?: string;
  parentPlaceId?: string | null;
  priceBandId?: string | null;
  tagIds?: string[];
  ownerId?: string | null;
  openingHours?: OpeningHoursDto[]; // New: structured opening hours
  /** Optional custom hostname for this place. Pass null/empty to clear. */
  customDomain?: string | null;
  faviconUrl?: string | null;
  /** Language this hostname opens in. Ignored when customDomain is empty. */
  domainLang?: string | null;
  /** GTM container ID (GTM-…). Empty string or null clears / disables on this custom domain. */
  gtmContainerId?: string | null;
  /** Meta Pixel ID. Empty clears it so the place inherits the town or region. */
  metaPixelId?: string | null;
  fbAppId?: string | null;
  fbAppSecret?: string | null;
  translations?: Array<{
    lang: Lang;
    name: string;
    slug?: string | null; // Optional custom slug, if not provided, will be generated from name
    shortDescription?: string | null; // HTML - for list view cards
    description?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    accessibility?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    seoImage?: string | null;
    seoKeywords?: string[];
  }>;
  isActive?: boolean;
  isCrawlable?: boolean;
  hasPriceList?: boolean;
  heroImage?: string | null;
  cardImage?: string | null;
  mapImage?: string | null;
  lat?: number | string | null; // Can be string from HTTP requests
  lng?: number | string | null; // Can be string from HTTP requests
  ratingAvg?: number | null;
  ratingCount?: number | null;
  extras?: any;
  plan?: PlacePlan;
  isFeatured?: boolean;
  featuredUntil?: Date | string | null;
  galleryLimitOverride?: number | null;
}

/**
 * Admin CRUD for places: translations, slugs, custom domains, GA, entitlements.
 * Writes invalidate the sitemap cache; domain changes assert hostname uniqueness.
 */
@Injectable()
export class AdminPlaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rbacService: RbacService,
    private readonly placeUpsellService: PlaceUpsellService,
    private readonly entitlementsService: EntitlementsService,
    private readonly sitemapService: SitemapService
  ) {}

  /**
   * Create slugs for a place in all languages
   * If only Hungarian translation exists, create slugs for all languages (hu, en, de) using the Hungarian name
   * @param throwOnConflict - If true, throw BadRequestException when slug conflict is detected instead of auto-resolving
   */
  private async createSlugsForPlace(
    placeId: string,
    siteId: string,
    translations: Array<{ lang: Lang; name: string; slug?: string | null }>,
    throwOnConflict: boolean = false
  ) {
    const siteRow = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { languages: true },
    });
    const published = normalizeLanguageList(siteRow?.languages ?? []);
    const languagesToCreate = normalizeLanguageList([
      ...(published.length ? published : [Lang.hu, Lang.en, Lang.de]),
      ...translations.map((item) => item.lang),
    ]);

    const fallbackName =
      translations.find((item) => item.lang === languagesToCreate[0])?.name ||
      translations.find((item) => item.lang === Lang.hu)?.name ||
      translations[0]?.name ||
      `place-${placeId}`;
    const translationByLang = new Map(translations.map((t) => [t.lang, t]));

    for (const lang of languagesToCreate) {
      // Prefer the current primary slug so renames chain onto the latest.
      const existingSlug = await this.prisma.slug.findFirst({
        where: {
          siteId,
          lang,
          entityType: SlugEntityType.place,
          entityId: placeId,
        },
        orderBy: [{ isPrimary: "desc" }, { updatedAt: "desc" }],
      });

      // Use translation name if available for this language, otherwise use Hungarian name as fallback
      const translation = translationByLang.get(lang);
      const nameToUse = translation?.name || fallbackName;

      // If custom slug is provided, use it (normalized), otherwise generate from name
      let baseSlug: string;
      if (translation?.slug && translation.slug.trim() !== "") {
        // Use custom slug, but normalize it
        baseSlug = generateSlug(translation.slug);
      } else {
        // Generate slug from name
        baseSlug = generateSlug(nameToUse);
      }

      if (!baseSlug || baseSlug.trim() === "") {
        // If slug is empty, use place ID as fallback
        baseSlug = `place-${placeId}`;
      }
      let slug = baseSlug;
      let counter = 1;

      // Check for slug conflicts
      const conflictingSlug = await this.prisma.slug.findFirst({
        where: {
          siteId,
          lang,
          slug,
          NOT: {
            id: existingSlug?.id, // Exclude the current slug from conflict check
          },
        },
      });

      // If conflict detected and throwOnConflict is true, throw error
      if (conflictingSlug && throwOnConflict) {
        throw new BadRequestException(
          `A slug „${slug}” már létezik ezen a nyelven (${lang}). Kérjük, használjon másik nevet.`
        );
      }

      // Auto-resolve conflicts by appending counter if needed (only if throwOnConflict is false)
      if (conflictingSlug && !throwOnConflict) {
        while (true) {
          const nextConflictingSlug = await this.prisma.slug.findFirst({
            where: {
              siteId,
              lang,
              slug,
              NOT: {
                id: existingSlug?.id,
              },
            },
          });

          if (!nextConflictingSlug) break;
          slug = `${baseSlug}-${counter}`;
          counter++;
        }
      }

      // Create or update the slug with redirect support
      if (existingSlug) {
        const oldSlug = existingSlug.slug;
        // Normalize the old slug to check if it contains accents
        const normalizedOldSlug = generateSlug(oldSlug);
        const needsNormalization = normalizedOldSlug !== oldSlug && normalizedOldSlug === slug;

        // If the slug has changed OR the old slug contains accents (needs normalization), create a redirect from old to new
        if (oldSlug !== slug || needsNormalization) {
          // First, check if there's already a slug with the new value (shouldn't happen due to conflict check, but safety)
          const newSlugExists = await this.prisma.slug.findUnique({
            where: { siteId_lang_slug: { siteId, lang, slug } },
          });

          if (!newSlugExists) {
            // Create new slug with isPrimary = true
            const newSlug = await this.prisma.slug.create({
              data: {
                siteId,
                lang,
                slug,
                entityType: SlugEntityType.place,
                entityId: placeId,
                isPrimary: true,
                isActive: true,
              },
            });

            // Update old slug to redirect to new slug
            await this.prisma.slug.update({
              where: { id: existingSlug.id },
              data: {
                isPrimary: false, // Old slug is no longer primary
                isActive: true, // Keep active so redirect works
                redirectToId: newSlug.id, // Redirect to new slug
              },
            });
          } else {
            // If new slug already exists, just update the existing slug to point to it
            await this.prisma.slug.update({
              where: { id: existingSlug.id },
              data: {
                isPrimary: false,
                isActive: true,
                redirectToId: newSlugExists.id,
              },
            });
          }
        } else {
          // Slug hasn't changed, just update if needed
          await this.prisma.slug.update({
            where: { id: existingSlug.id },
            data: {
              slug,
              isPrimary: true,
              isActive: true,
              redirectToId: null, // Clear any redirects
            },
          });
        }
      } else {
        await this.prisma.slug.create({
          data: {
            siteId,
            lang,
            slug,
            entityType: SlugEntityType.place,
            entityId: placeId,
            isPrimary: true,
            isActive: true,
          },
        });
      }
    }
  }

  /**
   * Persist a drag on the current filtered list. `orderedIds` is the new order of the
   * rows that moved; every other place in the same site/town keeps its relative place.
   * The first drag also freezes the previous featured/updated order into sortOrder.
   */
  async reorder(
    siteId: string | null | undefined,
    townId: string | undefined,
    orderedIds: string[],
    accessWhere?: Prisma.PlaceWhereInput
  ) {
    const ids = orderedIds.filter((id) => typeof id === "string" && id.length > 0);
    if (ids.length < 2) return { ok: true };
    const where: Prisma.PlaceWhereInput = {};
    if (siteId) where.siteId = siteId;
    if (townId) where.townId = townId;
    if (accessWhere) where.AND = [accessWhere];

    const current = await this.prisma.place.findMany({
      where,
      select: { id: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { isFeatured: "desc" }, { updatedAt: "desc" }, { id: "asc" }],
    });
    const allowed = new Set(current.map((row) => row.id));
    if (ids.some((id) => !allowed.has(id))) {
      throw new BadRequestException("place_reorder_mismatch");
    }
    const moved = new Set(ids);
    const start = current.findIndex((row) => moved.has(row.id));
    const rest = current.filter((row) => !moved.has(row.id)).map((row) => row.id);
    const next = [...rest.slice(0, start), ...ids, ...rest.slice(start)];
    await this.prisma.$transaction(
      next.map((id, index) =>
        this.prisma.place.update({ where: { id }, data: { sortOrder: index } })
      )
    );
    return { ok: true };
  }

  async findAll(
    siteId: string | null | undefined,
    page?: number,
    limit?: number,
    townId?: string,
    accessWhere?: Prisma.PlaceWhereInput
  ) {
    // Default pagination values
    const pageNum = page ? parseInt(String(page)) : 1;
    const limitNum = limit ? parseInt(String(limit)) : 10;

    const where: Prisma.PlaceWhereInput = {};
    if (siteId) where.siteId = siteId;
    if (townId) where.townId = townId;
    if (accessWhere) where.AND = [accessWhere];

    const include = {
      owner: { select: { id: true, isActive: true, role: true, email: true } },
      category: {
        include: {
          translations: true,
        },
      },
      priceBand: {
        include: {
          translations: true,
        },
      },
      tags: {
        include: {
          tag: {
            include: {
              translations: true,
            },
          },
        },
      },
      town: {
        include: {
          translations: true,
        },
      },
      translations: true,
      openingHours: {
        orderBy: { dayOfWeek: "asc" as const },
      },
    };

    // Get total count
    const total = await this.prisma.place.count({ where });

    // Get paginated results. Optional columns (parentPlaceId, Category.kind) may lag migrate.
    let places: any[];
    try {
      places = await this.prisma.place.findMany({
        where,
        include,
        orderBy: [
          { sortOrder: "asc" },
          { isFeatured: "desc" },
          { updatedAt: "desc" },
          { id: "asc" },
        ],
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
      });
    } catch (error) {
      if (
        !isMissingColumn(error, "parentPlaceId") &&
        !isMissingColumn(error, "kind") &&
        !isMissingColumn(error)
      ) {
        throw error;
      }
      // Fall back to a select that omits newer hierarchy columns.
      places = await this.prisma.place.findMany({
        where,
        orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }],
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        select: {
          id: true,
          siteId: true,
          townId: true,
          ownerId: true,
          categoryId: true,
          isActive: true,
          plan: true,
          isFeatured: true,
          featuredUntil: true,
          galleryLimitOverride: true,
          heroImage: true,
          cardImage: true,
          mapImage: true,
          lat: true,
          lng: true,
          priceBandId: true,
          ratingAvg: true,
          ratingCount: true,
          extras: true,
          createdAt: true,
          updatedAt: true,
          category: {
            select: {
              id: true,
              siteId: true,
              parentId: true,
              isActive: true,
              color: true,
              order: true,
              createdAt: true,
              updatedAt: true,
              translations: true,
            },
          },
          priceBand: { include: { translations: true } },
          tags: { include: { tag: { include: { translations: true } } } },
          town: { include: { translations: true } },
          translations: true,
          openingHours: { orderBy: { dayOfWeek: "asc" } },
        },
      } as any);
      places = places.map((place) => ({
        ...place,
        parentPlaceId: null,
        category: place.category ? { ...place.category, kind: "place" } : place.category,
      }));
    }

    // Always return paginated response
    return {
      places,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
    };
  }

  async findOne(id: string, siteId: string) {
    const place = await this.prisma.place.findFirst({
      where: { id, siteId },
      include: {
        category: {
          include: {
            translations: true,
          },
        },
        priceBand: {
          include: {
            translations: true,
          },
        },
        tags: {
          include: {
            tag: {
              include: {
                translations: true,
              },
            },
          },
        },
        town: {
          include: {
            translations: true,
          },
        },
        translations: true,
        openingHours: {
          orderBy: { dayOfWeek: "asc" },
        },
        galleries: true,
      },
    });

    if (!place) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_PLACE);
    }

    return place;
  }

  private async assertParentPlace(siteId: string, parentPlaceId?: string | null) {
    if (!parentPlaceId) return;
    const parent = await this.prisma.place.findFirst({
      where: { id: parentPlaceId, siteId },
      select: { id: true },
    });
    if (!parent) throw new BadRequestException("Parent place does not belong to this site");
  }

  /**
   * Town must belong to this site, or be standalone (Town.siteId null).
   * Place.siteId remains the required tenant/region FK even when the town is standalone —
   * optional Town.siteId vs required Place.siteId is intentional (geo vs tenant scope).
   */
  private async assertTownForSite(siteId: string, townId: string) {
    const town = await this.prisma.town.findFirst({
      where: { id: townId, OR: [{ siteId }, { siteId: null }] },
      select: { id: true },
    });
    if (!town) {
      throw new BadRequestException(
        "townId must belong to this site or be a standalone town (no region). Note: Place.siteId is always required for tenant scope even if Town.siteId is null."
      );
    }
  }

  /** Place customDomain inherits the parent Site's plan domain entitlement. */
  private async assertPlaceDomainEntitlement(siteId: string) {
    const ent = await this.entitlementsService.getBySiteId(siteId);
    assertSiteAllowsCustomDomain(
      ent,
      "A régió csomagja nem engedi a saját domaint (hely domain a régió jogosultságát örökli)."
    );
  }

  async create(dto: CreatePlaceDto, actorUserId?: string) {
    // Controllers may still accept legacy tenantId as a siteId alias; never pass it to Prisma.
    const {
      tagIds = [],
      translations,
      openingHours = [],
      lat: _lat,
      lng: _lng,
      parentPlaceId,
      customDomain: customDomainRaw,
      domainLang: domainLangRaw,
      gtmContainerId: gtmContainerIdRaw,
      metaPixelId: metaPixelIdRaw,
      fbAppId: fbAppIdRaw,
      fbAppSecret: fbAppSecretRaw,
      tenantId: _tenantId,
      ...placeData
    } = dto as CreatePlaceDto & { tenantId?: string };
    if (!dto.townId) {
      throw new BadRequestException("townId is required (places belong to a town)");
    }
    await this.assertTownForSite(dto.siteId, dto.townId);
    await this.assertParentPlace(dto.siteId, parentPlaceId);
    await this.entitlementsService.assertCanAddPlace(actorUserId, dto.siteId, dto.isActive === true);
    const createPlan = (dto.plan as PlacePlanType) || "free";
    if (dto.isActive === true && createPlan === "free" && actorUserId) {
      const actor = await this.prisma.user.findUnique({
        where: { id: actorUserId },
        select: { role: true },
      });
      if (actor?.role !== UserRole.superadmin) {
        throw new ForbiddenException("Free-plan places require superadmin approval to publish");
      }
    }
    if (customDomainRaw !== undefined && String(customDomainRaw ?? "").trim()) {
      await this.assertPlaceDomainEntitlement(dto.siteId);
    }
    const customDomain =
      customDomainRaw !== undefined
        ? await assertHostnameAvailable(this.prisma, customDomainRaw, {
            kind: "place",
            placeId: "__new__",
          })
        : null;
    let gtmContainerId: string | null = null;
    if (gtmContainerIdRaw !== undefined) {
      try {
        gtmContainerId = normalizeGtmContainerId(gtmContainerIdRaw);
      } catch {
        throw new BadRequestException(
          "Invalid Google Tag Manager container ID. Expected format: GTM-XXXXXXX"
        );
      }
    }

    // Validate image limit based on plan (default: free)
    // Note: Gallery images are now managed via Gallery entities and shortcodes, not place.gallery array
    const plan: PlacePlanType = (dto.plan as PlacePlanType) || "free";
    const imageCount = dto.heroImage ? 1 : 0;

    if (!canAddImage(plan, imageCount)) {
      const limit = plan === "free" ? 3 : plan === "basic" ? 15 : 30;
      throw new BadRequestException(
        `Plan "${plan}" allows maximum ${limit} images. You are trying to add ${imageCount} images.`
      );
    }

    // Validate featured status if provided
    if (dto.isFeatured === true && !canBeFeatured(plan)) {
      throw new BadRequestException(
        `Plan "${plan}" does not support featured placement. Upgrade to "pro" plan.`
      );
    }

    // Validate featuredUntil date (must be in the future if isFeatured is true)
    if (dto.isFeatured === true && dto.featuredUntil) {
      const featuredUntilDate =
        typeof dto.featuredUntil === "string" ? new Date(dto.featuredUntil) : dto.featuredUntil;
      if (featuredUntilDate <= new Date()) {
        throw new BadRequestException(
          "featuredUntil must be in the future when isFeatured is true"
        );
      }
    }

    // Convert lat and lng from string to number if needed (HTTP requests send numbers as strings)
    // Handle both number and string types (DTO says number, but HTTP can send strings)
    const lat =
      dto.lat === null || dto.lat === undefined
        ? null
        : typeof dto.lat === "string"
          ? dto.lat === ""
            ? null
            : parseFloat(dto.lat)
          : typeof dto.lat === "number"
            ? dto.lat
            : null;
    const lng =
      dto.lng === null || dto.lng === undefined
        ? null
        : typeof dto.lng === "string"
          ? dto.lng === ""
            ? null
            : parseFloat(dto.lng)
          : typeof dto.lng === "number"
            ? dto.lng
            : null;

    const siblings = await this.prisma.place.findMany({
      where: { siteId: dto.siteId },
      include: { translations: { select: { lang: true, name: true } } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    const sortOrder = alphabeticalInsertIndex(
      siblings.map((row) => pickDisplayName(row.translations, row.id)),
      pickDisplayName(translations)
    );
    if (siblings.length > 0) {
      await this.prisma.place.updateMany({
        where: { siteId: dto.siteId, sortOrder: { gte: sortOrder } },
        data: { sortOrder: { increment: 1 } },
      });
    }

    const place = await this.prisma.place.create({
      data: {
        ...placeData,
        townId: dto.townId,
        parentPlaceId: parentPlaceId || null,
        customDomain,
        domainLang: domainLanguage(domainLangRaw, Boolean(customDomain)),
        faviconUrl: customDomain ? String(dto.faviconUrl || "").trim() || null : null,
        gtmContainerId,
        metaPixelId: metaPixelIdRaw !== undefined ? metaPixelOrThrow(metaPixelIdRaw) : null,
        fbAppId: fbAppIdRaw !== undefined ? fbAppIdOrThrow(fbAppIdRaw) : null,
        fbAppSecret: fbAppSecretRaw !== undefined ? fbAppSecretOrThrow(fbAppSecretRaw) : null,
        lat,
        lng,
        plan: dto.plan || "free",
        isFeatured: dto.isFeatured ?? false,
        featuredUntil: dto.featuredUntil
          ? typeof dto.featuredUntil === "string"
            ? new Date(dto.featuredUntil)
            : dto.featuredUntil
          : null,
        isActive: dto.isActive ?? false,
        hasPriceList: dto.hasPriceList ?? false,
        sortOrder,
        translations: {
          create: translations.map((t) => ({
            lang: t.lang,
            name: t.name,
            shortDescription: t.shortDescription ?? null,
            description: t.description ?? null,
            address: t.address ?? null,
            phone: t.phone ?? null,
            email: t.email ?? null,
            website: t.website ?? null,
            accessibility: t.accessibility ?? null,
            seoTitle: t.seoTitle ?? null,
            seoDescription: t.seoDescription ?? null,
            seoImage: t.seoImage ?? null,
            seoKeywords: t.seoKeywords ?? [],
          })),
        },
        tags: {
          create: tagIds.map((tagId) => ({
            tagId,
          })),
        },
        openingHours: {
          create: openingHours.map((oh) => ({
            dayOfWeek: oh.dayOfWeek,
            isClosed: oh.isClosed,
            openTime: oh.isClosed ? null : oh.openTime,
            closeTime: oh.isClosed ? null : oh.closeTime,
          })),
        },
      },
      include: {
        category: {
          include: {
            translations: true,
          },
        },
        priceBand: {
          include: {
            translations: true,
          },
        },
        tags: {
          include: {
            tag: {
              include: {
                translations: true,
              },
            },
          },
        },
        town: {
          include: {
            translations: true,
          },
        },
        translations: true,
        openingHours: {
          orderBy: { dayOfWeek: "asc" },
        },
      },
    });

    // Automatically create slugs for all translations
    // Throw error if slug conflict is detected (admin should be aware of conflicts)
    await this.createSlugsForPlace(place.id, place.siteId, translations, true);

    this.sitemapService.invalidate();
    return place;
  }

  async update(id: string, siteId: string, dto: UpdatePlaceDto, userId?: string) {
    const place = await this.findOne(id, siteId);

    if (dto.isActive === true && place.isActive !== true && !place.ownerId) {
      await this.entitlementsService.assertCanAddPlace(userId, siteId, true);
    }

    // Validate featured status using EntitlementsService
    if (dto.isFeatured !== undefined && dto.isFeatured === true && place.isFeatured === false) {
      const ent = await this.entitlementsService.getBySiteId(siteId);
      const gate = this.placeUpsellService.getFeaturedGate(ent, false);

      if (gate.state !== "enabled") {
        throw new BadRequestException(gate.reason);
      }

      // Validate featuredUntil date (must be in the future if isFeatured is true)
      const featuredUntilDate = dto.featuredUntil
        ? typeof dto.featuredUntil === "string"
          ? new Date(dto.featuredUntil)
          : dto.featuredUntil
        : place.featuredUntil;
      if (featuredUntilDate && featuredUntilDate <= new Date()) {
        throw new BadRequestException(
          "featuredUntil must be in the future when isFeatured is true"
        );
      }
    }

    // Validate image limit based on plan
    // Note: Gallery images are now managed via Gallery entities and shortcodes, not place.gallery array
    if (dto.heroImage !== undefined) {
      const plan: PlacePlanType = (dto.plan as PlacePlanType) || place.plan || "free";
      const currentHeroImage = dto.heroImage !== undefined ? dto.heroImage : place.heroImage;
      const imageCount = currentHeroImage ? 1 : 0;

      if (!canAddImage(plan, imageCount)) {
        const limit = plan === "free" ? 3 : plan === "basic" ? 15 : 30;
        throw new BadRequestException(
          `Plan "${plan}" allows maximum ${limit} images. You are trying to use ${imageCount} images.`
        );
      }
    }

    // RBAC: Check permissions for restricted fields
    if (userId) {
      // Check if user can modify isActive (publish/activate); free → true is superadmin-only
      if (
        dto.isActive !== undefined &&
        !(await this.canModifyPlacePublish(userId, id, siteId, dto.isActive))
      ) {
        throw new ForbiddenException(
          dto.isActive === true
            ? "Free-plan places require superadmin approval to publish"
            : "Editor cannot modify place publish status"
        );
      }

      // Check if user can modify SEO fields (slug management)
      // Name changes also affect slugs, so they need SEO permission
      const hasSeoChanges = dto.translations?.some(
        (t) =>
          t.name !== undefined ||
          t.seoTitle !== undefined ||
          t.seoDescription !== undefined ||
          t.seoImage !== undefined ||
          t.seoKeywords !== undefined
      );
      if (hasSeoChanges && !(await this.canModifyPlaceSeo(userId, id, siteId))) {
        throw new ForbiddenException(
          "Editor cannot modify place SEO settings or name (which affects slugs)"
        );
      }
    }

    // Extract lat and lng separately to avoid them being included in restData as strings
    const {
      tagIds,
      translations,
      openingHours,
      lat: _lat,
      lng: _lng,
      customDomain: customDomainRaw,
      domainLang: domainLangRaw,
      faviconUrl: faviconUrlRaw,
      gtmContainerId: gtmContainerIdRaw,
      metaPixelId: metaPixelIdRaw,
      fbAppId: fbAppIdRaw,
      fbAppSecret: fbAppSecretRaw,
      ...restData
    } = dto;

    // Build update data object, explicitly handling all fields to ensure proper updates
    const updateData: any = {};

    // Copy all fields from restData (categoryId, townId, priceBandId, heroImage, isActive, etc.)
    if (restData.categoryId !== undefined) updateData.categoryId = restData.categoryId;
    if (customDomainRaw !== undefined) {
      if (String(customDomainRaw ?? "").trim()) {
        await this.assertPlaceDomainEntitlement(siteId);
      }
      updateData.customDomain = await assertHostnameAvailable(this.prisma, customDomainRaw, {
        kind: "place",
        placeId: id,
      });
      updateData.domainLang = domainLanguage(domainLangRaw, Boolean(updateData.customDomain));
      if (!updateData.customDomain) updateData.faviconUrl = null;
    }
    if (faviconUrlRaw !== undefined && updateData.faviconUrl === undefined) {
      updateData.faviconUrl = String(faviconUrlRaw || "").trim() || null;
    }
    if (gtmContainerIdRaw !== undefined) {
      try {
        updateData.gtmContainerId = normalizeGtmContainerId(gtmContainerIdRaw);
      } catch {
        throw new BadRequestException(
          "Invalid Google Tag Manager container ID. Expected format: GTM-XXXXXXX"
        );
      }
    }
    if (metaPixelIdRaw !== undefined) {
      updateData.metaPixelId = metaPixelOrThrow(metaPixelIdRaw);
    }
    if (fbAppIdRaw !== undefined) {
      updateData.fbAppId = fbAppIdOrThrow(fbAppIdRaw);
    }
    if (fbAppSecretRaw !== undefined) {
      updateData.fbAppSecret = fbAppSecretOrThrow(fbAppSecretRaw);
    }
    if (restData.parentPlaceId !== undefined) {
      if (restData.parentPlaceId && restData.parentPlaceId === id) {
        throw new BadRequestException("A place cannot belong to itself");
      }
      await this.assertParentPlace(siteId, restData.parentPlaceId);
      updateData.parentPlaceId = restData.parentPlaceId || null;
    }
    if (restData.townId !== undefined) {
      if (!restData.townId) {
        throw new BadRequestException("townId is required (places belong to a town)");
      }
      await this.assertTownForSite(siteId, restData.townId);
      updateData.townId = restData.townId;
    }
    if (restData.priceBandId !== undefined) updateData.priceBandId = restData.priceBandId;
    if (restData.heroImage !== undefined) updateData.heroImage = restData.heroImage;
    if (restData.cardImage !== undefined) updateData.cardImage = restData.cardImage;
    if (restData.mapImage !== undefined) updateData.mapImage = restData.mapImage;
    // Gallery is now managed via Gallery entities and shortcodes, not place.gallery array
    if (restData.isActive !== undefined) updateData.isActive = restData.isActive;
    if (restData.isCrawlable !== undefined) updateData.isCrawlable = restData.isCrawlable;
    if (restData.hasPriceList !== undefined) updateData.hasPriceList = restData.hasPriceList;
    if (restData.ratingAvg !== undefined) updateData.ratingAvg = restData.ratingAvg;
    if (restData.ratingCount !== undefined) updateData.ratingCount = restData.ratingCount;
    if (restData.extras !== undefined) updateData.extras = restData.extras;
    if (restData.ownerId !== undefined) updateData.ownerId = restData.ownerId;
    if (restData.plan !== undefined) updateData.plan = restData.plan;
    if (restData.isFeatured !== undefined) updateData.isFeatured = restData.isFeatured;
    if (restData.featuredUntil !== undefined) updateData.featuredUntil = restData.featuredUntil;
    if (restData.galleryLimitOverride !== undefined)
      updateData.galleryLimitOverride = restData.galleryLimitOverride;

    // Explicitly handle lat and lng to ensure null values are properly set
    // Convert string to number if needed (HTTP requests send numbers as strings)
    // Handle both number and string types (DTO says number, but HTTP can send strings)
    if (dto.lat !== undefined) {
      updateData.lat =
        dto.lat === null || dto.lat === undefined
          ? null
          : typeof dto.lat === "string"
            ? dto.lat === ""
              ? null
              : parseFloat(dto.lat)
            : typeof dto.lat === "number"
              ? dto.lat
              : null;
    }
    if (dto.lng !== undefined) {
      updateData.lng =
        dto.lng === null || dto.lng === undefined
          ? null
          : typeof dto.lng === "string"
            ? dto.lng === ""
              ? null
              : parseFloat(dto.lng)
            : typeof dto.lng === "number"
              ? dto.lng
              : null;
    }
    // Handle featuredUntil date conversion
    if (dto.featuredUntil !== undefined) {
      updateData.featuredUntil = dto.featuredUntil
        ? typeof dto.featuredUntil === "string"
          ? new Date(dto.featuredUntil)
          : dto.featuredUntil
        : null;
    }

    await this.prisma.place.update({
      where: { id },
      data: updateData,
    });

    if (updateData.lat !== undefined || updateData.lng !== undefined) {
      const nextLat = updateData.lat !== undefined ? updateData.lat : place.lat;
      const nextLng = updateData.lng !== undefined ? updateData.lng : place.lng;
      if (nextLat != null && nextLng != null && (nextLat !== place.lat || nextLng !== place.lng)) {
        await this.prisma.event.updateMany({
          where: {
            placeId: id,
            OR: [
              { lat: null },
              { lng: null },
              { AND: [{ lat: place.lat }, { lng: place.lng }] },
            ],
          },
          data: { lat: nextLat, lng: nextLng },
        });
      }
    }

    if (tagIds !== undefined) {
      await this.prisma.placeTag.deleteMany({
        where: { placeId: id },
      });
      if (tagIds.length > 0) {
        await this.prisma.placeTag.createMany({
          data: tagIds.map((tagId) => ({
            placeId: id,
            tagId,
          })),
        });
      }
    }

    // Handle opening hours updates
    if (openingHours !== undefined) {
      // Delete existing opening hours
      await this.prisma.placeOpeningHours.deleteMany({
        where: { placeId: id },
      });

      // Create new opening hours
      if (openingHours.length > 0) {
        await this.prisma.placeOpeningHours.createMany({
          data: openingHours.map((oh) => ({
            placeId: id,
            dayOfWeek: oh.dayOfWeek,
            isClosed: oh.isClosed,
            openTime: oh.isClosed ? null : oh.openTime,
            closeTime: oh.isClosed ? null : oh.closeTime,
          })),
        });
      }
    }

    if (translations) {
      const actor = userId
        ? await this.rbacService.copyActor(userId, undefined, siteId, id)
        : { role: null, siteRole: null, placeRole: null };
      if (!canEditCopy(actor, "place")) {
        const existing = await this.prisma.placeTranslation.findMany({ where: { placeId: id } });
        if (placeCopyChanged(existing, translations)) {
          throw new ForbiddenException(
            "Only the site owner or a superadmin can edit place translations"
          );
        }
      } else for (const translation of translations) {
        await this.prisma.placeTranslation.upsert({
          where: {
            placeId_lang: {
              placeId: id,
              lang: translation.lang,
            },
          },
          update: {
            name: translation.name,
            shortDescription: translation.shortDescription ?? null,
            description: translation.description ?? null,
            address: translation.address ?? null,
            phone: translation.phone ?? null,
            email: translation.email ?? null,
            website: translation.website ?? null,
            accessibility: translation.accessibility ?? null,
            seoTitle: translation.seoTitle ?? null,
            seoDescription: translation.seoDescription ?? null,
            seoImage: translation.seoImage ?? null,
            seoKeywords: translation.seoKeywords ?? [],
          },
          create: {
            placeId: id,
            lang: translation.lang,
            name: translation.name,
            shortDescription: translation.shortDescription ?? null,
            description: translation.description ?? null,
            address: translation.address ?? null,
            phone: translation.phone ?? null,
            email: translation.email ?? null,
            website: translation.website ?? null,
            accessibility: translation.accessibility ?? null,
            seoTitle: translation.seoTitle ?? null,
            seoDescription: translation.seoDescription ?? null,
            seoImage: translation.seoImage ?? null,
            seoKeywords: translation.seoKeywords ?? [],
          },
        });
      }
    }

    // Update slugs for all languages, but only if user has permission (owner/manager can, editor cannot)
    // Slugs are updated when name changes, which is part of SEO/slug management
    if (!userId || (await this.canModifyPlaceSeo(userId, id, siteId))) {
      // Fetch all current translations to ensure we have the complete set
      const allTranslations = await this.prisma.placeTranslation.findMany({
        where: { placeId: id },
        select: { lang: true, name: true },
      });

      // If we have translations from the update, merge them with existing ones
      // (prefer updated translations over existing ones)
      const translationMap = new Map<Lang, { name: string; slug?: string | null }>();
      allTranslations.forEach((t) => {
        translationMap.set(t.lang, { name: t.name });
      });
      if (translations) {
        for (const translation of translations) {
          translationMap.set(translation.lang, {
            name: translation.name,
            slug: translation.slug ?? undefined,
          });
        }
      }

      // Convert to array format expected by createSlugsForPlace
      const translationsForSlugs = Array.from(translationMap.entries()).map(([lang, data]) => ({
        lang: lang as Lang,
        name: data.name,
        slug: data.slug,
      }));

      // Create/update slugs for all languages (only if user has permission)
      if (translationsForSlugs.length > 0) {
        // Throw error if slug conflict is detected (admin should be aware of conflicts)
        await this.createSlugsForPlace(id, siteId, translationsForSlugs, true);
      }
    }

    this.sitemapService.invalidate();
    return this.findOne(id, siteId);
  }

  async remove(id: string, siteId: string, userId?: string) {
    await this.findOne(id, siteId);

    // RBAC: Only owner or siteadmin can delete place
    if (userId && !(await this.canDeletePlace(userId, id, siteId))) {
      throw new ForbiddenException("Only owner or siteadmin can delete place");
    }

    const events = await this.prisma.event.findMany({
      where: { placeId: id },
      select: { id: true },
    });
    const eventIds = events.map((event) => event.id);

    // Drop dependents first. A plain place.delete stops on events, products,
    // galleries and analytics rows when those foreign keys are not cascading.
    await this.prisma.$transaction([
      ...(eventIds.length
        ? [
            this.prisma.slug.deleteMany({
              where: { entityType: SlugEntityType.event, entityId: { in: eventIds } },
            }),
          ]
        : []),
      this.prisma.slug.deleteMany({
        where: { entityType: SlugEntityType.place, entityId: id },
      }),
      this.prisma.gallery.deleteMany({ where: { placeId: id } }),
      this.prisma.event.deleteMany({ where: { placeId: id } }),
      this.prisma.productClickDaily.deleteMany({ where: { placeId: id } }),
      this.prisma.product.deleteMany({ where: { placeId: id } }),
      this.prisma.analyticsDaily.deleteMany({ where: { placeId: id } }),
      this.prisma.place.updateMany({
        where: { parentPlaceId: id },
        data: { parentPlaceId: null },
      }),
      this.prisma.place.delete({ where: { id } }),
    ]);

    this.sitemapService.invalidate();
    return { message: "Place deleted successfully" };
  }

  /**
   * Check if user can modify place publish status (isActive).
   * Free-plan publish (→ true) is superadmin-only. Unpublish / paid publish: owner/manager/siteadmin.
   */
  private async canModifyPlacePublish(
    userId: string,
    placeId: string,
    siteId: string,
    nextIsActive?: boolean
  ): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) return false;
    if (user.role === UserRole.superadmin) return true;

    const place = await this.prisma.place.findUnique({
      where: { id: placeId },
      select: { plan: true, isActive: true },
    });
    if (!place) return false;

    // Free places need superadmin approval before they appear publicly.
    if (place.plan === "free" && nextIsActive === true && place.isActive !== true) {
      return false;
    }

    const siteMembership = await this.prisma.siteMembership.findUnique({
      where: {
        siteId_userId: {
          siteId,
          userId,
        },
      },
    });

    if (siteMembership?.role === SiteRole.siteadmin) return true;
    if (user.role === UserRole.admin) return true;

    const placeMembership = await this.prisma.placeMembership.findUnique({
      where: {
        placeId_userId: {
          placeId,
          userId,
        },
      },
    });

    if (!placeMembership) return false;

    return placeMembership.role === PlaceRole.owner || placeMembership.role === PlaceRole.manager;
  }

  /**
   * Check if user can modify place SEO settings (slug management)
   * Permission: owner ✅, manager ✅, editor ❌
   */
  private async canModifyPlaceSeo(
    userId: string,
    placeId: string,
    siteId: string
  ): Promise<boolean> {
    // Same logic as canModifyPlacePublish
    return this.canModifyPlacePublish(userId, placeId, siteId);
  }

  /**
   * Check if user can delete place
   * Permission: owner ✅ (or tenantadmin), manager ❌, editor ❌
   */
  private async canDeletePlace(userId: string, placeId: string, siteId: string): Promise<boolean> {
    // Check global user role
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) return false;

    // Superadmin can always delete
    if (user.role === UserRole.superadmin) return true;

    // Check tenant membership
    const siteMembership = await this.prisma.siteMembership.findUnique({
      where: {
        siteId_userId: {
          siteId,
          userId,
        },
      },
    });

    // Tenantadmin can delete
    if (siteMembership?.role === SiteRole.siteadmin) return true;

    // Check place membership - only owner can delete
    const placeMembership = await this.prisma.placeMembership.findUnique({
      where: {
        placeId_userId: {
          placeId,
          userId,
        },
      },
    });

    return placeMembership?.role === PlaceRole.owner;
  }

  /**
   * Generate missing slugs for all places in a tenant
   */
  async generateMissingSlugs(siteId: string) {
    const places = await this.prisma.place.findMany({
      where: { siteId },
      include: {
        translations: true,
      },
    });

    let createdCount = 0;
    let skippedCount = 0;

    for (const place of places) {
      for (const translation of place.translations) {
        // Check if slug already exists
        const existingSlug = await this.prisma.slug.findFirst({
          where: {
            siteId,
            lang: translation.lang,
            entityType: SlugEntityType.place,
            entityId: place.id,
          },
        });

        if (existingSlug) {
          skippedCount++;
          continue;
        }

        // Generate slug
        const baseSlug = generateSlug(translation.name);
        let slug = baseSlug;
        let counter = 1;

        // Check for conflicts
        while (true) {
          const conflictingSlug = await this.prisma.slug.findFirst({
            where: {
              siteId,
              lang: translation.lang,
              slug,
            },
          });

          if (!conflictingSlug) break;
          slug = `${baseSlug}-${counter}`;
          counter++;
        }

        // Create the slug
        await this.prisma.slug.create({
          data: {
            siteId,
            lang: translation.lang,
            slug,
            entityType: SlugEntityType.place,
            entityId: place.id,
            isPrimary: true,
            isActive: true,
          },
        });

        createdCount++;
      }
    }

    return {
      message: "Missing slugs generated successfully",
      created: createdCount,
      skipped: skippedCount,
    };
  }
}

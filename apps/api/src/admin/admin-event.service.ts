import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { Prisma, SlugEntityType, UserRole, SiteRole, PlaceRole } from "@prisma/client";
import { Lang } from "../common/language-code";
import { NotificationsService } from "../notifications/notifications.service";
import { RbacService } from "../auth/rbac.service";
import { EntitlementsService } from "../entitlements/entitlements.service";
import { generateSlug } from "../slug/slug.helper";
import { normalizeGtmContainerId } from "../common/gtm-container-id";
import { metaPixelOrThrow } from "../common/meta-pixel-id";
import { fbAppIdOrThrow, fbAppSecretOrThrow } from "../common/fb-app-id";
import { assertHostnameAvailable } from "../common/assert-hostname-available";
import { domainLanguage } from "../common/domain-lang";
import { assertSiteAllowsCustomDomain } from "../entitlements/assert-custom-domain-allowed";
import { SitemapService } from "../seo/sitemap.service";
import { ERROR_MESSAGES } from "../common/constants/error-messages";
import { alphabeticalInsertIndex, pickDisplayName } from "./alphabetical-sort";

export interface CreateEventDto {
  siteId: string;
  placeId: string;
  categoryId?: string | null; // Legacy: kept for backward compatibility
  categoryIds?: string[]; // New: multiple categories support
  tagIds?: string[];
  createdByUserId?: string | null; // User who created the event (for audit trail)
  /** Optional custom hostname for this event. */
  customDomain?: string | null;
  faviconUrl?: string | null;
  /** Language this hostname opens in. Ignored when customDomain is empty. */
  domainLang?: string | null;
  /** GTM container ID (GTM-…). Empty string or null disables on this custom domain. */
  gtmContainerId?: string | null;
  /** Meta Pixel ID. Empty inherits the place, then the town, then the region. */
  metaPixelId?: string | null;
  fbAppId?: string | null;
  fbAppSecret?: string | null;
  translations: Array<{
    lang: Lang;
    title: string;
    slug?: string | null; // Optional custom slug, if not provided, will be generated from title
    shortDescription?: string | null;
    description?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    facebook?: string | null;
    whatsapp?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    seoImage?: string | null;
    seoKeywords?: string[];
  }>;
  isActive?: boolean;
  isCrawlable?: boolean;
  isPublished?: boolean;
  isPinned?: boolean;
  isRainSafe?: boolean; // New: whether event is rain-safe
  showOnMap?: boolean; // Whether to show event in map view event box
  startDate: Date | string;
  endDate?: Date | string | null;
  heroImage?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface UpdateEventDto {
  placeId?: string;
  categoryId?: string | null; // Legacy: kept for backward compatibility
  categoryIds?: string[]; // New: multiple categories support
  tagIds?: string[];
  /** Optional custom hostname for this event. Pass null/empty to clear. */
  customDomain?: string | null;
  faviconUrl?: string | null;
  /** Language this hostname opens in. Ignored when customDomain is empty. */
  domainLang?: string | null;
  /** GTM container ID (GTM-…). Empty string or null clears / disables on this custom domain. */
  gtmContainerId?: string | null;
  /** Meta Pixel ID. Empty inherits the place, then the town, then the region. */
  metaPixelId?: string | null;
  fbAppId?: string | null;
  fbAppSecret?: string | null;
  translations?: Array<{
    lang: Lang;
    title: string;
    slug?: string | null; // Optional custom slug, if not provided, will be generated from title
    shortDescription?: string | null;
    description?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    facebook?: string | null;
    whatsapp?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    seoImage?: string | null;
    seoKeywords?: string[];
  }>;
  isActive?: boolean;
  isCrawlable?: boolean;
  isPublished?: boolean;
  isPinned?: boolean;
  isRainSafe?: boolean; // New: whether event is rain-safe
  showOnMap?: boolean; // Whether to show event in map view event box
  startDate?: Date | string;
  endDate?: Date | string | null;
  heroImage?: string | null;
  lat?: number | null;
  lng?: number | null;
}

/**
 * Admin CRUD for events: translations, slugs, custom domains, notifications, entitlements.
 * Writes invalidate the sitemap cache.
 */
@Injectable()
export class AdminEventService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly rbacService: RbacService,
    private readonly sitemapService: SitemapService,
    private readonly entitlementsService: EntitlementsService
  ) {}

  /**
   * Create slugs for an event in all languages
   * @param throwOnConflict - If true, throw BadRequestException when slug conflict is detected instead of auto-resolving
   */
  private async createSlugsForEvent(
    eventId: string,
    siteId: string,
    translations: Array<{ lang: Lang; title: string; slug?: string | null }>,
    throwOnConflict: boolean = false
  ) {
    for (const translation of translations) {
      // If custom slug is provided, use it (normalized), otherwise generate from title
      let baseSlug: string;
      if (translation.slug && translation.slug.trim() !== "") {
        // Use custom slug, but normalize it
        baseSlug = generateSlug(translation.slug);
      } else {
        // Generate slug from title
        baseSlug = generateSlug(translation.title);
      }

      if (!baseSlug || baseSlug.trim() === "") {
        // If slug is empty, use event ID as fallback
        baseSlug = `event-${eventId}`;
      }
      let slug = baseSlug;
      let counter = 1;

      // Check for existing slugs
      const existing = await this.prisma.slug.findFirst({
        where: {
          siteId,
          lang: translation.lang,
          slug,
          NOT: {
            entityType: SlugEntityType.event,
            entityId: eventId,
          },
        },
      });

      // If conflict detected and throwOnConflict is true, throw error
      if (existing && throwOnConflict) {
        const langName =
          translation.lang === Lang.hu
            ? "magyar"
            : translation.lang === Lang.en
              ? "angol"
              : "német";
        throw new BadRequestException(
          `A slug "${slug}" már létezik ${langName} nyelven. Kérjük, használjon másik címet vagy módosítsa a meglévő eseményt.`
        );
      }

      // Auto-resolve conflicts by appending counter if needed (only if throwOnConflict is false)
      if (existing && !throwOnConflict) {
        while (true) {
          const nextExisting = await this.prisma.slug.findFirst({
            where: {
              siteId,
              lang: translation.lang,
              slug,
              NOT: {
                entityType: SlugEntityType.event,
                entityId: eventId,
              },
            },
          });

          if (!nextExisting) break;
          slug = `${baseSlug}-${counter}`;
          counter++;
        }
      }

      // Check if slug already exists for this event and language
      const existingSlugForEvent = await this.prisma.slug.findFirst({
        where: {
          siteId,
          lang: translation.lang,
          entityType: SlugEntityType.event,
          entityId: eventId,
        },
      });

      if (existingSlugForEvent) {
        // Update existing slug instead of creating a new one
        // First, set all other slugs for this event+lang to isPrimary=false
        await this.prisma.slug.updateMany({
          where: {
            siteId,
            lang: translation.lang,
            entityType: SlugEntityType.event,
            entityId: eventId,
            id: { not: existingSlugForEvent.id },
          },
          data: {
            isPrimary: false,
          },
        });

        // Update the existing slug
        await this.prisma.slug.update({
          where: { id: existingSlugForEvent.id },
          data: {
            slug,
            isPrimary: true,
            isActive: true,
            redirectToId: null, // Clear any redirects
          },
        });
      } else {
        // Create new slug
        await this.prisma.slug.create({
          data: {
            siteId,
            lang: translation.lang,
            slug,
            entityType: SlugEntityType.event,
            entityId: eventId,
            isPrimary: true,
            isActive: true,
          },
        });
      }
    }
  }

  /**
   * Create slugs for an event with redirect support when slug changes
   * @param throwOnConflict - If true, throw BadRequestException when slug conflict is detected instead of auto-resolving
   */
  private async createSlugsForEventWithRedirects(
    eventId: string,
    siteId: string,
    translations: Array<{ lang: Lang; title: string; slug?: string | null }>,
    existingSlugsByLang: Map<Lang, any>,
    throwOnConflict: boolean = false
  ) {
    for (const translation of translations) {
      // If custom slug is provided, use it (normalized), otherwise generate from title
      let baseSlug: string;
      if (translation.slug && translation.slug.trim() !== "") {
        // Use custom slug, but normalize it
        baseSlug = generateSlug(translation.slug);
      } else {
        // Generate slug from title
        baseSlug = generateSlug(translation.title);
      }

      if (!baseSlug || baseSlug.trim() === "") {
        // If slug is empty, use event ID as fallback
        baseSlug = `event-${eventId}`;
      }
      let slug = baseSlug;
      let counter = 1;

      const existingSlug = existingSlugsByLang.get(translation.lang);

      // Check for existing slugs (excluding current event's slugs)
      const existing = await this.prisma.slug.findFirst({
        where: {
          siteId,
          lang: translation.lang,
          slug,
          NOT: {
            OR: [
              { entityType: SlugEntityType.event, entityId: eventId },
              { id: existingSlug?.id }, // Also exclude the current slug if it exists
            ],
          },
        },
      });

      // If conflict detected and throwOnConflict is true, throw error
      if (existing && throwOnConflict) {
        const langName =
          translation.lang === Lang.hu
            ? "magyar"
            : translation.lang === Lang.en
              ? "angol"
              : "német";
        throw new BadRequestException(
          `A slug "${slug}" már létezik ${langName} nyelven. Kérjük, használjon másik címet vagy módosítsa a meglévő eseményt.`
        );
      }

      // Auto-resolve conflicts by appending counter if needed (only if throwOnConflict is false)
      if (existing && !throwOnConflict) {
        while (true) {
          const nextExisting = await this.prisma.slug.findFirst({
            where: {
              siteId,
              lang: translation.lang,
              slug,
              NOT: {
                OR: [
                  { entityType: SlugEntityType.event, entityId: eventId },
                  { id: existingSlug?.id },
                ],
              },
            },
          });

          if (!nextExisting) break;
          slug = `${baseSlug}-${counter}`;
          counter++;
        }
      }

      if (existingSlug) {
        const oldSlug = existingSlug.slug;
        // Normalize the old slug to check if it contains accents
        const normalizedOldSlug = generateSlug(oldSlug);
        const needsNormalization = normalizedOldSlug !== oldSlug && normalizedOldSlug === slug;

        // If the slug has changed OR the old slug contains accents (needs normalization), create a redirect from old to new
        if (oldSlug !== slug || needsNormalization) {
          // Check if there's already a slug with the new value
          const newSlugExists = await this.prisma.slug.findUnique({
            where: { siteId_lang_slug: { siteId, lang: translation.lang, slug } },
          });

          if (!newSlugExists) {
            // First, set all other slugs for this event+lang to isPrimary=false
            await this.prisma.slug.updateMany({
              where: {
                siteId,
                lang: translation.lang,
                entityType: SlugEntityType.event,
                entityId: eventId,
                id: { not: existingSlug.id },
              },
              data: {
                isPrimary: false,
              },
            });

            // Create new slug with isPrimary = true
            const newSlug = await this.prisma.slug.create({
              data: {
                siteId,
                lang: translation.lang,
                slug,
                entityType: SlugEntityType.event,
                entityId: eventId,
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
          // First, set all other slugs for this event+lang to isPrimary=false
          await this.prisma.slug.updateMany({
            where: {
              siteId,
              lang: translation.lang,
              entityType: SlugEntityType.event,
              entityId: eventId,
              id: { not: existingSlug.id },
            },
            data: {
              isPrimary: false,
            },
          });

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
        // No existing slug, create new one
        // First, set all other slugs for this event+lang to isPrimary=false (safety check)
        await this.prisma.slug.updateMany({
          where: {
            siteId,
            lang: translation.lang,
            entityType: SlugEntityType.event,
            entityId: eventId,
          },
          data: {
            isPrimary: false,
          },
        });

        await this.prisma.slug.create({
          data: {
            siteId,
            lang: translation.lang,
            slug,
            entityType: SlugEntityType.event,
            entityId: eventId,
            isPrimary: true,
            isActive: true,
          },
        });
      }
    }
  }

  async findAll(
    siteId: string | null | undefined,
    page?: number,
    limit?: number,
    placeId?: string,
    townId?: string,
    accessWhere?: Prisma.EventWhereInput
  ) {
    try {
      // Default pagination values
      const pageNum = page ? parseInt(String(page)) : 1;
      const limitNum = limit ? parseInt(String(limit)) : 10;

      const where: Prisma.EventWhereInput = {};
      if (siteId) where.siteId = siteId;
      if (accessWhere) where.AND = [accessWhere];
      if (placeId) {
        where.placeId = placeId;
      } else if (townId) {
        // Server-side town filter avoids client under-fetch (wide window + client slice).
        const places = await this.prisma.place.findMany({
          where: { townId, ...(siteId ? { siteId } : {}) },
          select: { id: true },
        });
        const placeIds = places.map((p) => p.id);
        if (placeIds.length === 0) {
          return {
            events: [],
            pagination: {
              page: pageNum,
              limit: limitNum,
              total: 0,
              totalPages: 1,
            },
          };
        }
        where.placeId = { in: placeIds };
      }

      // Get total count
      const total = await this.prisma.event.count({ where });

      // Get paginated results
      const events = await this.prisma.event.findMany({
        where,
        include: {
          place: {
            include: {
              translations: true,
            },
          },
          category: {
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
          translations: true,
        },
        orderBy: [{ sortOrder: "asc" }, { isPinned: "desc" }, { startDate: "asc" }],
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
      });

      // Always return paginated response
      return {
        events,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
      };
    } catch (error) {
      console.error("Error in AdminEventService.findAll:", error);
      // Re-throw with more context
      throw new BadRequestException(
        `Failed to fetch events: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  async findOne(id: string, siteId: string) {
    const event = await this.prisma.event.findFirst({
      where: { id, siteId },
      include: {
        place: {
          include: {
            translations: true,
          },
        },
        category: {
          include: {
            translations: true,
          },
        },
        categories: {
          include: {
            category: {
              include: {
                translations: true,
              },
            },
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
        translations: true,
      },
    });

    if (!event) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_EVENT);
    }

    return event;
  }

  private async assertEventCapacity(actorUserId: string | undefined, siteId: string, placeId: string) {
    await this.entitlementsService.assertCanAddEvent(actorUserId, siteId, placeId);
  }

  async create(dto: CreateEventDto) {
    const {
      tagIds = [],
      categoryIds = [],
      translations,
      isPublished,
      customDomain: customDomainRaw,
      domainLang: domainLangRaw,
      gtmContainerId: gtmContainerIdRaw,
      metaPixelId: metaPixelIdRaw,
      fbAppId: fbAppIdRaw,
      fbAppSecret: fbAppSecretRaw,
      ...eventData
    } = dto;

    // Validate that at least one translation is provided
    if (!translations || translations.length === 0) {
      throw new BadRequestException("At least one translation is required");
    }

    // Validate startDate
    if (!dto.startDate) {
      throw new BadRequestException("startDate is required");
    }

    if (!dto.placeId) {
      throw new BadRequestException("placeId is required (events belong to a place)");
    }

    const place = await this.prisma.place.findFirst({
      where: { id: dto.placeId, siteId: dto.siteId },
      select: { id: true, lat: true, lng: true },
    });
    if (!place) {
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_PLACE_ID_SAME_SITE);
    }

    if (dto.isActive !== false) {
      await this.assertEventCapacity(dto.createdByUserId || undefined, dto.siteId, dto.placeId);
    }

    let customDomain: string | null = null;
    if (customDomainRaw !== undefined && String(customDomainRaw ?? "").trim()) {
      const ent = await this.entitlementsService.getBySiteId(dto.siteId);
      assertSiteAllowsCustomDomain(
        ent,
        "A régió csomagja nem engedi a saját domaint (esemény domain a régió jogosultságát örökli)."
      );
      customDomain = await assertHostnameAvailable(this.prisma, customDomainRaw, {
        kind: "event",
        eventId: "__new__",
      });
    }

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

    const siblings = await this.prisma.event.findMany({
      where: { siteId: dto.siteId },
      include: { translations: { select: { lang: true, title: true } } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    const sortOrder = alphabeticalInsertIndex(
      siblings.map((row) => pickDisplayName(row.translations, row.id)),
      pickDisplayName(translations)
    );
    if (siblings.length > 0) {
      await this.prisma.event.updateMany({
        where: { siteId: dto.siteId, sortOrder: { gte: sortOrder } },
        data: { sortOrder: { increment: 1 } },
      });
    }

    const event = await this.prisma.event.create({
      data: {
        ...eventData,
        customDomain,
        domainLang: domainLanguage(domainLangRaw, Boolean(customDomain)),
        faviconUrl: customDomain ? String(dto.faviconUrl || "").trim() || null : null,
        gtmContainerId,
        metaPixelId: metaPixelIdRaw !== undefined ? metaPixelOrThrow(metaPixelIdRaw) : null,
        fbAppId: fbAppIdRaw !== undefined ? fbAppIdOrThrow(fbAppIdRaw) : null,
        fbAppSecret: fbAppSecretRaw !== undefined ? fbAppSecretOrThrow(fbAppSecretRaw) : null,
        placeId: dto.placeId,
        ...(dto.createdByUserId ? { createdByUserId: dto.createdByUserId } : {}),
        startDate: typeof dto.startDate === "string" ? new Date(dto.startDate) : dto.startDate,
        endDate: dto.endDate
          ? typeof dto.endDate === "string"
            ? new Date(dto.endDate)
            : dto.endDate
          : null,
        isActive: dto.isActive ?? true,
        isPinned: dto.isPinned ?? false,
        isRainSafe: dto.isRainSafe ?? false,
        showOnMap: dto.showOnMap ?? true,
        lat: dto.lat ?? place.lat,
        lng: dto.lng ?? place.lng,
        sortOrder,
        // Gallery is now managed via Gallery entities and shortcodes, not event.gallery array
        translations: {
          create: translations.map((t) => ({
            lang: t.lang,
            title: t.title,
            shortDescription: t.shortDescription ?? null,
            description: t.description ?? null,
            phone: t.phone ?? null,
            email: t.email ?? null,
            website: t.website ?? null,
            facebook: t.facebook ?? null,
            whatsapp: t.whatsapp ?? null,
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
        categories: {
          create: categoryIds.map((categoryId) => ({
            categoryId,
          })),
        },
      },
      include: {
        place: {
          include: {
            translations: true,
          },
        },
        category: {
          include: {
            translations: true,
          },
        },
        categories: {
          include: {
            category: {
              include: {
                translations: true,
              },
            },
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
        translations: true,
      },
    });

    // Generate slugs for the event
    // Throw error if slug conflict is detected (admin should be aware of conflicts)
    await this.createSlugsForEvent(
      event.id,
      dto.siteId,
      translations.map((t) => ({ lang: t.lang, title: t.title, slug: t.slug ?? undefined })),
      true
    );

    // Send notification about new event
    // Use setTimeout to avoid blocking the response
    setTimeout(() => {
      this.notificationsService.notifyNewEvent(event.id).catch((error) => {
        console.error("Error sending new event notification:", error);
      });
    }, 100);

    this.sitemapService.invalidate();
    return event;
  }

  async update(id: string, siteId: string, dto: UpdateEventDto, actorUserId?: string) {
    const event = await this.findOne(id, siteId);
    if (actorUserId && dto.isActive === true && event.isActive !== true) {
      await this.assertEventCapacity(actorUserId, siteId, event.placeId);
    }
    const {
      tagIds,
      categoryIds,
      translations,
      isPublished,
      customDomain: customDomainRaw,
      domainLang: domainLangRaw,
      faviconUrl: faviconUrlRaw,
      ...eventData
    } = dto;

    // Update translations if provided
    if (translations && translations.length > 0) {
      // Delete existing translations
      await this.prisma.eventTranslation.deleteMany({
        where: { eventId: id },
      });

      // Create new translations
      await this.prisma.eventTranslation.createMany({
        data: translations.map((t) => ({
          eventId: id,
          lang: t.lang,
          title: t.title,
          shortDescription: t.shortDescription ?? null,
          description: t.description ?? null,
          phone: t.phone ?? null,
          email: t.email ?? null,
          website: t.website ?? null,
          facebook: t.facebook ?? null,
          whatsapp: t.whatsapp ?? null,
          seoTitle: t.seoTitle ?? null,
          seoDescription: t.seoDescription ?? null,
          seoImage: t.seoImage ?? null,
          seoKeywords: t.seoKeywords ?? [],
        })),
      });

      // Update slugs for the event with redirect support
      // Get existing slugs before updating
      const existingSlugs = await this.prisma.slug.findMany({
        where: {
          siteId,
          entityType: SlugEntityType.event,
          entityId: id,
        },
      });

      // Create a map of existing slugs by language
      const existingSlugsByLang = new Map(existingSlugs.map((s) => [s.lang, s]));

      // Create new slugs (this will handle redirects if slug changed)
      // Throw error if slug conflict is detected (admin should be aware of conflicts)
      await this.createSlugsForEventWithRedirects(
        id,
        siteId,
        translations.map((t) => ({ lang: t.lang, title: t.title, slug: t.slug ?? undefined })),
        existingSlugsByLang,
        true
      );
    }

    // Update tags if provided
    if (tagIds !== undefined) {
      // Delete existing tags
      await this.prisma.eventTag.deleteMany({
        where: { eventId: id },
      });

      // Create new tags
      if (tagIds.length > 0) {
        await this.prisma.eventTag.createMany({
          data: tagIds.map((tagId) => ({
            eventId: id,
            tagId,
          })),
        });
      }
    }

    // Update categories if provided
    if (categoryIds !== undefined) {
      // Delete existing categories
      await this.prisma.eventCategory.deleteMany({
        where: { eventId: id },
      });

      // Create new categories
      if (categoryIds.length > 0) {
        await this.prisma.eventCategory.createMany({
          data: categoryIds.map((categoryId) => ({
            eventId: id,
            categoryId,
          })),
        });
      }
    }

    // Update event data
    const {
      placeId: nextPlaceId,
      gtmContainerId: gtmContainerIdRaw,
      metaPixelId: metaPixelIdRaw,
      fbAppId: fbAppIdRaw,
      fbAppSecret: fbAppSecretRaw,
      ...restEventData
    } = eventData;
    const updateData: any = { ...restEventData };

    if (nextPlaceId !== undefined) {
      if (!nextPlaceId) {
        throw new BadRequestException("placeId is required (events belong to a place)");
      }
      const place = await this.prisma.place.findFirst({
        where: { id: nextPlaceId, siteId },
        select: { id: true },
      });
      if (!place) {
        throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_PLACE_ID_SAME_SITE);
      }
      updateData.placeId = nextPlaceId;
    }

    if (customDomainRaw !== undefined) {
      if (String(customDomainRaw ?? "").trim()) {
        const ent = await this.entitlementsService.getBySiteId(siteId);
        assertSiteAllowsCustomDomain(
          ent,
          "A régió csomagja nem engedi a saját domaint (esemény domain a régió jogosultságát örökli)."
        );
      }
      updateData.customDomain = await assertHostnameAvailable(this.prisma, customDomainRaw, {
        kind: "event",
        eventId: id,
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

    if (dto.startDate !== undefined) {
      updateData.startDate =
        typeof dto.startDate === "string" ? new Date(dto.startDate) : dto.startDate;
    }
    if (dto.endDate !== undefined) {
      updateData.endDate = dto.endDate
        ? typeof dto.endDate === "string"
          ? new Date(dto.endDate)
          : dto.endDate
        : null;
    }
    // Gallery is now managed via Gallery entities and shortcodes, not event.gallery array
    if (dto.isRainSafe !== undefined) {
      updateData.isRainSafe = dto.isRainSafe;
    }

    if (dto.showOnMap !== undefined) {
      updateData.showOnMap = dto.showOnMap;
    }

    const updated = await this.prisma.event.update({
      where: { id },
      data: updateData,
      include: {
        place: {
          include: {
            translations: true,
          },
        },
        category: {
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
        translations: true,
      },
    });

    this.sitemapService.invalidate();
    return updated;
  }

  async remove(id: string, siteId: string, userId?: string) {
    const event = await this.findOne(id, siteId);

    // RBAC: Only owner or manager can delete event (editor cannot)
    if (userId && event.placeId && !(await this.canDeleteEvent(userId, event.placeId, siteId))) {
      throw new ForbiddenException("Editor cannot delete events");
    }

    await this.prisma.event.delete({
      where: { id },
    });

    this.sitemapService.invalidate();
    return { message: "Event deleted successfully" };
  }

  /**
   * Check if user can delete event
   * Permission: owner ✅, manager ✅, editor ❌
   */
  private async canDeleteEvent(userId: string, placeId: string, siteId: string): Promise<boolean> {
    // Check global user role
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) return false;

    // Superadmin and tenantadmin can always delete
    if (user.role === UserRole.superadmin) return true;

    const siteMembership = await this.prisma.siteMembership.findUnique({
      where: {
        siteId_userId: {
          siteId,
          userId,
        },
      },
    });

    if (siteMembership?.role === SiteRole.siteadmin) return true;

    // Check place membership
    const placeMembership = await this.prisma.placeMembership.findUnique({
      where: {
        placeId_userId: {
          placeId,
          userId,
        },
      },
    });

    if (!placeMembership) return false;

    // Owner and manager can delete, editor cannot
    return placeMembership.role === PlaceRole.owner || placeMembership.role === PlaceRole.manager;
  }
}

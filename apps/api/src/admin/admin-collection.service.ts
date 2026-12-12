import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { Prisma } from "@prisma/client";
import { Lang } from "../common/language-code";
import { assertHostnameAvailable } from "../common/assert-hostname-available";
import { domainLanguage } from "../common/domain-lang";
import { metaPixelOrThrow } from "../common/meta-pixel-id";
import { fbAppIdOrThrow, fbAppSecretOrThrow } from "../common/fb-app-id";
import { SitemapService } from "../seo/sitemap.service";
import { ERROR_MESSAGES } from "../common/constants/error-messages";
import { alphabeticalInsertIndex, pickDisplayName } from "./alphabetical-sort";

const collectionTagInclude = {
  tags: {
    include: {
      tag: {
        include: {
          translations: true,
        },
      },
    },
  },
} as const;

/** Payload to create a curated collection of regions (sites). */
export interface CreateCollectionDto {
  slug: string;
  domain?: string | null;
  domainLang?: string | null;
  faviconUrl?: string | null;
  /** Meta Pixel ID. Empty disables the pixel on this curator page. */
  metaPixelId?: string | null;
  fbAppId?: string | null;
  fbAppSecret?: string | null;
  isActive?: boolean;
  isCrawlable?: boolean;
  order?: number;
  /** Catalog Tag ids (same Tag model as places/events). */
  tagIds?: string[];
  translations: Array<{
    lang: Lang;
    title: string;
    description?: string | null;
    heroImage?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    seoImage?: string | null;
    seoKeywords?: string[];
  }>;
}

/** Partial update for a collection; translations replace the full set when provided. */
export interface UpdateCollectionDto {
  slug?: string;
  domain?: string | null;
  domainLang?: string | null;
  faviconUrl?: string | null;
  /** Meta Pixel ID. Empty disables the pixel on this curator page. */
  metaPixelId?: string | null;
  fbAppId?: string | null;
  fbAppSecret?: string | null;
  isActive?: boolean;
  isCrawlable?: boolean;
  order?: number;
  /** When set, replaces the full CollectionTag set. */
  tagIds?: string[];
  translations?: Array<{
    lang: Lang;
    title: string;
    description?: string | null;
    heroImage?: string | null;
    seoTitle?: string | null;
    seoDescription?: string | null;
    seoImage?: string | null;
    seoKeywords?: string[];
  }>;
}

/** Add a place or an event to a collection. */
export interface CreateCollectionItemDto {
  collectionId: string;
  placeId?: string | null;
  eventId?: string | null;
  order?: number;
  isHighlighted?: boolean;
  translations?: Array<{
    lang: Lang;
    titleOverride?: string | null;
    descriptionOverride?: string | null;
    imageOverride?: string | null;
  }>;
}

export interface UpdateCollectionItemDto {
  order?: number;
  isHighlighted?: boolean;
  translations?: Array<{
    lang: Lang;
    titleOverride?: string | null;
    descriptionOverride?: string | null;
    imageOverride?: string | null;
  }>;
}

/**
 * Admin CRUD for collections and their place or event items.
 * Hostname changes go through {@link assertHostnameAvailable}; writes invalidate the sitemap cache.
 */
@Injectable()
export class AdminCollectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sitemapService: SitemapService
  ) {}

  /** Attach the place or event a list row points at. Rows with a missing target are dropped. */
  private async attachTargets<T extends { placeId: string | null; eventId: string | null }>(
    items: T[]
  ) {
    const placeIds = items.map((item) => item.placeId).filter((id): id is string => !!id);
    const eventIds = items.map((item) => item.eventId).filter((id): id is string => !!id);
    const [places, events] = await Promise.all([
      placeIds.length
        ? this.prisma.place.findMany({
            where: { id: { in: placeIds } },
            select: {
              id: true,
              siteId: true,
              townId: true,
              translations: { select: { lang: true, name: true } },
            },
          })
        : [],
      eventIds.length
        ? this.prisma.event.findMany({
            where: { id: { in: eventIds } },
            select: {
              id: true,
              siteId: true,
              translations: { select: { lang: true, title: true } },
              place: { select: { townId: true } },
            },
          })
        : [],
    ]);
    const placeById = new Map(places.map((place) => [place.id, place]));
    const eventById = new Map(events.map((event) => [event.id, event]));
    const attached: Array<
      T & {
        kind: "place" | "event";
        target: {
          id: string;
          kind: "place" | "event";
          siteId: string;
          townId: string | null;
          translations: Array<{ lang: string; name: string }>;
        };
      }
    > = [];
    for (const item of items) {
      if (item.placeId) {
        const place = placeById.get(item.placeId);
        if (!place) continue;
        attached.push({
          ...item,
          kind: "place",
          target: {
            id: place.id,
            kind: "place",
            siteId: place.siteId,
            townId: place.townId,
            translations: place.translations,
          },
        });
      } else if (item.eventId) {
        const event = eventById.get(item.eventId);
        if (!event) continue;
        attached.push({
          ...item,
          kind: "event",
          target: {
            id: event.id,
            kind: "event",
            siteId: event.siteId,
            townId: event.place.townId,
            translations: event.translations.map((row) => ({ lang: row.lang, name: row.title })),
          },
        });
      }
    }
    return attached;
  }

  private async resolveContentTarget(placeId?: string | null, eventId?: string | null) {
    const place = placeId?.trim() || null;
    const event = eventId?.trim() || null;
    if ((place ? 1 : 0) + (event ? 1 : 0) !== 1) {
      throw new BadRequestException("Each list item must be one place or one event");
    }
    if (place) {
      const row = await this.prisma.place.findUnique({ where: { id: place }, select: { id: true } });
      if (!row) throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_PLACE);
      return { placeId: place, eventId: null };
    }
    const row = await this.prisma.event.findUnique({ where: { id: event! }, select: { id: true } });
    if (!row) throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_EVENT);
    return { placeId: null, eventId: event };
  }

  /** Places and events for the collection picker. Empty filters mean every region and town. */
  async picker(siteId?: string, townId?: string) {
    const [places, events, towns] = await Promise.all([
      this.prisma.place.findMany({
        where: {
          isActive: true,
          ...(siteId ? { siteId } : {}),
          ...(townId ? { townId } : {}),
        },
        select: {
          id: true,
          siteId: true,
          townId: true,
          translations: { select: { lang: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.event.findMany({
        where: {
          isActive: true,
          ...(siteId ? { siteId } : {}),
          ...(townId ? { place: { townId } } : {}),
        },
        select: {
          id: true,
          siteId: true,
          translations: { select: { lang: true, title: true } },
          place: { select: { townId: true } },
        },
        orderBy: { startDate: "desc" },
      }),
      this.prisma.town.findMany({
        where: siteId ? { siteId } : {},
        select: { id: true, siteId: true, translations: { select: { lang: true, name: true } } },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    return {
      towns,
      items: [
        ...places.map((place) => ({
          kind: "place" as const,
          id: place.id,
          siteId: place.siteId,
          townId: place.townId,
          translations: place.translations,
        })),
        ...events.map((event) => ({
          kind: "event" as const,
          id: event.id,
          siteId: event.siteId,
          townId: event.place.townId,
          translations: event.translations.map((row) => ({ lang: row.lang, name: row.title })),
        })),
      ],
    };
  }

  /** All collections with translations, items, and `itemsCount` (null sites filtered out). */
  async findAll() {
    try {
      const collections = await this.prisma.collection.findMany({
        include: {
          translations: true,
          ...collectionTagInclude,
          items: {
            include: { translations: true },
            orderBy: { order: "asc" },
          },
        },
        orderBy: [{ order: "asc" }, { createdAt: "desc" }],
      });

      const sanitizedCollections = await Promise.all(
        collections.map(async (collection) => {
          const items = await this.attachTargets(collection.items);
          return {
            ...collection,
            items,
            itemsCount: items.length,
          };
        })
      );

      return sanitizedCollections;
    } catch (error) {
      console.error("Error in findAll collections:", error);
      console.error("Error stack:", error instanceof Error ? error.stack : "No stack trace");
      throw error;
    }
  }

  /** Single collection with translations, tags, and ordered items. */
  async findOne(id: string) {
    const collection = await this.prisma.collection.findUnique({
      where: { id },
      include: {
        translations: true,
        ...collectionTagInclude,
        items: {
          include: { translations: true },
          orderBy: { order: "asc" },
        },
      },
    });

    if (!collection) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_COLLECTION);
    }

    return {
      ...collection,
      items: await this.attachTargets(collection.items),
    };
  }

  /**
   * Create a collection; asserts custom domain uniqueness when set.
   * @sideeffect Invalidates sitemap cache
   */
  async create(dto: CreateCollectionDto) {
    // Validate slug uniqueness
    const existing = await this.prisma.collection.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) {
      throw new BadRequestException(`Collection with slug "${dto.slug}" already exists`);
    }

    const domain =
      dto.domain !== undefined
        ? await assertHostnameAvailable(this.prisma, dto.domain, {
            kind: "collection",
            collectionId: "__new__",
          })
        : null;

    let order = dto.order;
    if (order === undefined) {
      const siblings = await this.prisma.collection.findMany({
        include: { translations: { select: { lang: true, title: true } } },
        orderBy: [{ order: "asc" }, { id: "asc" }],
      });
      order = alphabeticalInsertIndex(
        siblings.map((row) => pickDisplayName(row.translations, row.slug)),
        pickDisplayName(dto.translations, dto.slug)
      );
      if (siblings.length > 0) {
        await this.prisma.collection.updateMany({
          where: { order: { gte: order } },
          data: { order: { increment: 1 } },
        });
      }
    }
    const tagIds = dto.tagIds || [];
    const created = await this.prisma.collection.create({
      data: {
        slug: dto.slug,
        domain,
        domainLang: domainLanguage(dto.domainLang, Boolean(domain)),
        faviconUrl: domain ? String(dto.faviconUrl || "").trim() || null : null,
        metaPixelId: dto.metaPixelId !== undefined ? metaPixelOrThrow(dto.metaPixelId) : null,
        fbAppId: dto.fbAppId !== undefined ? fbAppIdOrThrow(dto.fbAppId) : null,
        fbAppSecret: dto.fbAppSecret !== undefined ? fbAppSecretOrThrow(dto.fbAppSecret) : null,
        isActive: dto.isActive ?? false,
        isCrawlable: dto.isCrawlable ?? true,
        // Default alphabetical insert; drag-reorder overrides later.
        order,
        translations: {
          create: dto.translations.map((t) => ({
            lang: t.lang,
            title: t.title,
            description: t.description || null,
            heroImage: t.heroImage || null,
            seoTitle: t.seoTitle || null,
            seoDescription: t.seoDescription || null,
            seoImage: t.seoImage || null,
            seoKeywords: t.seoKeywords || [],
          })),
        },
        tags: {
          create: tagIds.map((tagId) => ({ tagId })),
        },
      },
      include: {
        translations: true,
        ...collectionTagInclude,
        items: true,
      },
    });
    this.sitemapService.invalidate();
    return created;
  }

  /**
   * Update collection fields; replacing `translations` deletes and recreates all rows.
   * @sideeffect Invalidates sitemap cache
   */
  async update(id: string, dto: UpdateCollectionDto) {
    const collection = await this.findOne(id);

    // Validate slug uniqueness if changed
    if (dto.slug && dto.slug !== collection.slug) {
      const existing = await this.prisma.collection.findUnique({
        where: { slug: dto.slug },
      });
      if (existing) {
        throw new BadRequestException(`Collection with slug "${dto.slug}" already exists`);
      }
      const formerHit = await this.prisma.collection.findFirst({
        where: { formerSlugs: { has: dto.slug }, NOT: { id } },
      });
      if (formerHit) {
        throw new BadRequestException(`Collection with slug "${dto.slug}" already exists`);
      }
    }

    // Update main fields
    const updateData: Prisma.CollectionUpdateInput = {};
    if (dto.slug !== undefined && dto.slug !== collection.slug) {
      const nextFormer = Array.from(
        new Set([...(collection.formerSlugs || []), collection.slug].filter((s) => s && s !== dto.slug))
      );
      updateData.slug = dto.slug;
      updateData.formerSlugs = nextFormer;
    } else if (dto.slug !== undefined) {
      updateData.slug = dto.slug;
    }
    if (dto.domain !== undefined) {
      updateData.domain = await assertHostnameAvailable(this.prisma, dto.domain, {
        kind: "collection",
        collectionId: id,
      });
      updateData.domainLang = domainLanguage(dto.domainLang, Boolean(updateData.domain));
      if (!updateData.domain) updateData.faviconUrl = null;
    }
    if (dto.faviconUrl !== undefined && updateData.faviconUrl === undefined) {
      updateData.faviconUrl = String(dto.faviconUrl || "").trim() || null;
    }
    if (dto.isActive !== undefined) updateData.isActive = dto.isActive;
    if (dto.isCrawlable !== undefined) updateData.isCrawlable = dto.isCrawlable;
    if (dto.order !== undefined) updateData.order = dto.order;
    if (dto.metaPixelId !== undefined) updateData.metaPixelId = metaPixelOrThrow(dto.metaPixelId);
    if (dto.fbAppId !== undefined) updateData.fbAppId = fbAppIdOrThrow(dto.fbAppId);
    if (dto.fbAppSecret !== undefined) updateData.fbAppSecret = fbAppSecretOrThrow(dto.fbAppSecret);

    // Update translations if provided
    if (dto.translations) {
      // Delete existing translations and create new ones
      await this.prisma.collectionTranslation.deleteMany({
        where: { collectionId: id },
      });

      updateData.translations = {
        create: dto.translations.map((t) => ({
          lang: t.lang,
          title: t.title,
          description: t.description || null,
          heroImage: t.heroImage || null,
          seoTitle: t.seoTitle || null,
          seoDescription: t.seoDescription || null,
          seoImage: t.seoImage || null,
          seoKeywords: t.seoKeywords || [],
        })),
      };
    }

    if (dto.tagIds !== undefined) {
      await this.prisma.collectionTag.deleteMany({ where: { collectionId: id } });
      if (dto.tagIds.length > 0) {
        await this.prisma.collectionTag.createMany({
          data: dto.tagIds.map((tagId) => ({
            collectionId: id,
            tagId,
          })),
        });
      }
    }

    const updated = await this.prisma.collection.update({
      where: { id },
      data: updateData,
      include: {
        translations: true,
        ...collectionTagInclude,
        items: {
          include: { translations: true },
          orderBy: { order: "asc" },
        },
      },
    });
    this.sitemapService.invalidate();
    return {
      ...updated,
      items: await this.attachTargets(updated.items),
    };
  }

  /**
   * Delete a collection and cascade items.
   * @sideeffect Invalidates sitemap cache
   */
  async delete(id: string) {
    const collection = await this.findOne(id);
    const deleted = await this.prisma.collection.delete({
      where: { id },
    });
    this.sitemapService.invalidate();
    return deleted;
  }

  // Collection Items

  /** Attach a place or event to a collection with optional override translations. */
  async addItem(dto: CreateCollectionItemDto) {
    const collection = await this.prisma.collection.findUnique({
      where: { id: dto.collectionId },
    });
    if (!collection) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_COLLECTION);
    }
    const target = await this.resolveContentTarget(dto.placeId, dto.eventId);
    const created = await this.prisma.collectionItem.create({
      data: {
        collectionId: dto.collectionId,
        placeId: target.placeId,
        eventId: target.eventId,
        order: dto.order ?? 0,
        isHighlighted: dto.isHighlighted ?? false,
        translations: dto.translations
          ? {
              create: dto.translations.map((t) => ({
                lang: t.lang,
                titleOverride: t.titleOverride || null,
                descriptionOverride: t.descriptionOverride || null,
                imageOverride: t.imageOverride || null,
              })),
            }
          : undefined,
      },
      include: { translations: true },
    });
    const [withTarget] = await this.attachTargets([created]);
    return withTarget;
  }

  /** Update item order/highlight; replacing translations recreates all override rows. */
  async updateItem(itemId: string, dto: UpdateCollectionItemDto) {
    const item = await this.prisma.collectionItem.findUnique({
      where: { id: itemId },
    });
    if (!item) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_COLLECTION_ITEM);
    }

    const updateData: Prisma.CollectionItemUpdateInput = {};
    if (dto.order !== undefined) updateData.order = dto.order;
    if (dto.isHighlighted !== undefined) updateData.isHighlighted = dto.isHighlighted;

    // Update translations if provided
    if (dto.translations) {
      // Delete existing translations and create new ones
      await this.prisma.collectionItemTranslation.deleteMany({
        where: { collectionItemId: itemId },
      });

      updateData.translations = {
        create: dto.translations.map((t) => ({
          lang: t.lang,
          titleOverride: t.titleOverride || null,
          descriptionOverride: t.descriptionOverride || null,
          imageOverride: t.imageOverride || null,
        })),
      };
    }

    const updated = await this.prisma.collectionItem.update({
      where: { id: itemId },
      data: updateData,
      include: { translations: true },
    });
    const [withTarget] = await this.attachTargets([updated]);
    return withTarget;
  }

  /** Remove one collection item by id. */
  async deleteItem(itemId: string) {
    const item = await this.prisma.collectionItem.findUnique({
      where: { id: itemId },
    });
    if (!item) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_COLLECTION_ITEM);
    }

    return this.prisma.collectionItem.delete({
      where: { id: itemId },
    });
  }

  async reorderItems(collectionId: string, itemIds: string[]) {
    // Verify collection exists
    const collection = await this.prisma.collection.findUnique({
      where: { id: collectionId },
      include: { items: true },
    });
    if (!collection) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_COLLECTION);
    }

    // Verify all items belong to this collection
    const itemIdsSet = new Set(itemIds);
    const collectionItemIds = new Set(collection.items.map((item) => item.id));
    for (const itemId of itemIds) {
      if (!collectionItemIds.has(itemId)) {
        throw new BadRequestException(
          `Item ${itemId} does not belong to collection ${collectionId}`
        );
      }
    }

    // Update order for each item
    await Promise.all(
      itemIds.map((itemId, index) =>
        this.prisma.collectionItem.update({
          where: { id: itemId },
          data: { order: index },
        })
      )
    );

    return this.findOne(collectionId);
  }

  /**
   * Replace the full item set for a collection (create / update / delete by diff).
   * @param items - Desired ordered list; missing existing ids are removed
   */
  async updateItems(
    collectionId: string,
    items: Array<{
      id?: string;
      placeId?: string | null;
      eventId?: string | null;
      order: number;
      isHighlighted?: boolean;
      translations?: Array<{
        lang: Lang;
        titleOverride?: string | null;
        descriptionOverride?: string | null;
        imageOverride?: string | null;
      }>;
    }>
  ) {
    // Verify collection exists
    const collection = await this.prisma.collection.findUnique({
      where: { id: collectionId },
      include: { items: true },
    });
    if (!collection) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_COLLECTION);
    }

    const targets = await Promise.all(
      items.map((item) => this.resolveContentTarget(item.placeId, item.eventId))
    );

    const existingItems = collection.items;
    const existingItemIds = new Set(existingItems.map((item) => item.id));
    const newItemIds = new Set(
      items.map((item) => item.id).filter((id): id is string => !!id && !id.startsWith("temp-"))
    );

    // Delete items that are not in the new array
    const itemsToDelete = existingItems.filter((item) => !newItemIds.has(item.id));
    if (itemsToDelete.length > 0) {
      await this.prisma.collectionItem.deleteMany({
        where: {
          id: { in: itemsToDelete.map((item) => item.id) },
        },
      });
    }

    // Update or create items
    try {
    await Promise.all(
      items.map(async (itemData, index) => {
        const target = targets[index];
        const isNewItem =
          !itemData.id || itemData.id.startsWith("temp-") || !existingItemIds.has(itemData.id);

        if (isNewItem) {
          await this.prisma.collectionItem.create({
            data: {
              collectionId,
              placeId: target.placeId,
              eventId: target.eventId,
              order: index,
              isHighlighted: itemData.isHighlighted || false,
              translations:
                itemData.translations && itemData.translations.length > 0
                  ? {
                      create: itemData.translations.map((t) => ({
                        lang: t.lang,
                        titleOverride: t.titleOverride || null,
                        descriptionOverride: t.descriptionOverride || null,
                        imageOverride: t.imageOverride || null,
                      })),
                    }
                  : undefined,
            },
          });
        } else {
          // Update existing item
          await this.prisma.collectionItem.update({
            where: { id: itemData.id },
            data: {
              order: index,
              isHighlighted:
                itemData.isHighlighted !== undefined ? itemData.isHighlighted : undefined,
              translations: itemData.translations
                ? {
                    deleteMany: {},
                    create: itemData.translations.map((t) => ({
                      lang: t.lang,
                      titleOverride: t.titleOverride || null,
                      descriptionOverride: t.descriptionOverride || null,
                      imageOverride: t.imageOverride || null,
                    })),
                  }
                : undefined,
            },
          });
        }
      })
    );
      return await this.findOne(collectionId);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}

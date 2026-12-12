import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { ERROR_MESSAGES } from "../common/constants/error-messages";
import { PrismaService } from "../prisma/prisma.service";
import { Lang } from "../common/language-code";
import { generateSlug } from "../slug/slug.helper";
import { alphabeticalInsertIndex, pickDisplayName } from "./alphabetical-sort";

export interface TagTranslationInput {
  lang: Lang;
  name: string;
  slug?: string | null;
  description?: string | null;
}

export interface CreateTagDto {
  /** null / omitted after normalize = global tag */
  siteId?: string | null;
  translations: TagTranslationInput[];
  isActive?: boolean;
}

export interface UpdateTagDto {
  siteId?: string | null;
  translations?: TagTranslationInput[];
  isActive?: boolean;
}

/** List filter: global-only, one region, or (picker) region + globals. */
export type TagScopeFilter = "global" | string;

@Injectable()
export class AdminTagService {
  constructor(private readonly prisma: PrismaService) {}

  /** Tags usable in a region: that site's rows plus globals. */
  static visibleInSite(siteId: string): Prisma.TagWhereInput {
    return { OR: [{ siteId }, { siteId: null }] };
  }

  private scopeWhere(
    scope: TagScopeFilter | undefined,
    includeGlobal = false
  ): Prisma.TagWhereInput {
    if (!scope || scope === "global") {
      return { siteId: null };
    }
    if (includeGlobal) {
      return { OR: [{ siteId: scope }, { siteId: null }] };
    }
    return { siteId: scope };
  }

  private exactScopeWhere(siteId: string | null): Prisma.TagWhereInput {
    return siteId === null ? { siteId: null } : { siteId };
  }

  private normalizeTranslations(rows: TagTranslationInput[] | undefined): TagTranslationInput[] {
    if (!rows?.length) return [];
    const out: TagTranslationInput[] = [];
    for (const row of rows) {
      const name = String(row.name || "").trim();
      if (!name) continue;
      const lang = String(row.lang || "")
        .trim()
        .toLowerCase()
        .split("-")[0] as Lang;
      if (!lang) continue;
      const slugRaw = String(row.slug || "").trim();
      out.push({
        lang,
        name,
        slug: slugRaw || generateSlug(name) || "tag",
        description: row.description?.trim() ? row.description : null,
      });
    }
    return out;
  }

  private async assertUniqueNameInScope(args: {
    siteId: string | null;
    lang: string;
    name: string;
    excludeId?: string;
  }) {
    const name = args.name.trim();
    if (!name) return;
    const clash = await this.prisma.tag.findFirst({
      where: {
        AND: [
          this.exactScopeWhere(args.siteId),
          args.excludeId ? { id: { not: args.excludeId } } : {},
          {
            translations: {
              some: {
                lang: args.lang,
                name: { equals: name, mode: "insensitive" },
              },
            },
          },
        ],
      },
      select: { id: true },
    });
    if (clash) {
      throw new BadRequestException(
        "A tag with this name already exists in this scope for this language."
      );
    }
  }

  /** Allocate a slug unique within scope + language. */
  private async allocateSlug(
    siteId: string | null,
    lang: string,
    baseNameOrSlug: string,
    excludeTagId?: string
  ) {
    const base = generateSlug(baseNameOrSlug) || "tag";
    let candidate = base;
    let n = 2;
    for (;;) {
      const hit = await this.prisma.tagTranslation.findFirst({
        where: {
          lang,
          slug: candidate,
          tag: {
            AND: [
              this.exactScopeWhere(siteId),
              excludeTagId ? { id: { not: excludeTagId } } : {},
            ],
          },
        },
        select: { id: true },
      });
      if (!hit) return candidate;
      candidate = `${base}-${n}`;
      n += 1;
      if (n > 200) {
        throw new BadRequestException("Could not allocate a unique tag slug in this scope");
      }
    }
  }

  private async prepareTranslations(
    siteId: string | null,
    rows: TagTranslationInput[],
    excludeTagId?: string
  ) {
    const normalized = this.normalizeTranslations(rows);
    if (!normalized.length) {
      throw new BadRequestException("At least one language with a name is required");
    }
    const prepared: Array<{
      lang: Lang;
      name: string;
      slug: string;
      description: string | null;
    }> = [];
    for (const row of normalized) {
      await this.assertUniqueNameInScope({
        siteId,
        lang: row.lang,
        name: row.name,
        excludeId: excludeTagId,
      });
      const slug = await this.allocateSlug(siteId, row.lang, row.slug || row.name, excludeTagId);
      prepared.push({
        lang: row.lang,
        name: row.name,
        slug,
        description: row.description ?? null,
      });
    }
    return prepared;
  }

  async findAll(
    scope: TagScopeFilter | undefined,
    page?: number,
    limit?: number,
    options?: { includeGlobal?: boolean }
  ) {
    const pageNum = page ? parseInt(String(page)) : 1;
    const limitNum = limit ? parseInt(String(limit)) : 10;
    const where = this.scopeWhere(scope, Boolean(options?.includeGlobal));

    const total = await this.prisma.tag.count({ where });
    const tags = await this.prisma.tag.findMany({
      where,
      include: {
        translations: true,
        site: {
          select: {
            id: true,
            slug: true,
            translations: { select: { lang: true, name: true } },
          },
        },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      skip: (pageNum - 1) * limitNum,
      take: limitNum,
    });

    return {
      tags,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
    };
  }

  async findOne(id: string, expectedSiteId?: string | null) {
    const tag = await this.prisma.tag.findFirst({
      where: {
        id,
        ...(expectedSiteId !== undefined ? { siteId: expectedSiteId } : {}),
      },
      include: {
        translations: true,
        site: {
          select: {
            id: true,
            slug: true,
            translations: { select: { lang: true, name: true } },
          },
        },
      },
    });

    if (!tag) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_TAG);
    }

    return tag;
  }

  async create(dto: CreateTagDto) {
    const siteId = dto.siteId && String(dto.siteId).trim() ? dto.siteId.trim() : null;

    if (siteId) {
      const site = await this.prisma.site.findUnique({ where: { id: siteId }, select: { id: true } });
      if (!site) {
        throw new BadRequestException(ERROR_MESSAGES.NOT_FOUND_SITE ?? "Site not found");
      }
    }

    const translations = await this.prepareTranslations(siteId, dto.translations);

    const siblings = await this.prisma.tag.findMany({
      where: { siteId },
      include: { translations: { select: { lang: true, name: true } } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    });
    const sortOrder = alphabeticalInsertIndex(
      siblings.map((row) => pickDisplayName(row.translations, row.id)),
      pickDisplayName(translations)
    );
    if (siblings.length > 0) {
      await this.prisma.tag.updateMany({
        where: { siteId, sortOrder: { gte: sortOrder } },
        data: { sortOrder: { increment: 1 } },
      });
    }

    return this.prisma.tag.create({
      data: {
        siteId,
        isActive: dto.isActive ?? true,
        sortOrder,
        translations: {
          create: translations.map((t) => ({
            lang: t.lang,
            name: t.name,
            slug: t.slug,
            description: t.description,
          })),
        },
      },
      include: {
        translations: true,
        site: {
          select: {
            id: true,
            slug: true,
            translations: { select: { lang: true, name: true } },
          },
        },
      },
    });
  }

  async update(id: string, dto: UpdateTagDto) {
    const existing = await this.findOne(id);
    const nextSiteId =
      dto.siteId !== undefined
        ? dto.siteId && String(dto.siteId).trim()
          ? dto.siteId.trim()
          : null
        : existing.siteId;

    if (dto.siteId !== undefined && nextSiteId) {
      const site = await this.prisma.site.findUnique({
        where: { id: nextSiteId },
        select: { id: true },
      });
      if (!site) {
        throw new BadRequestException(ERROR_MESSAGES.NOT_FOUND_SITE ?? "Site not found");
      }
    }

    const updateData: Prisma.TagUpdateInput = {};
    if (dto.siteId !== undefined) {
      updateData.site = nextSiteId ? { connect: { id: nextSiteId } } : { disconnect: true };
    }
    if (dto.isActive !== undefined) {
      updateData.isActive = dto.isActive;
    }

    if (Object.keys(updateData).length) {
      await this.prisma.tag.update({
        where: { id },
        data: updateData,
      });
    }

    if (dto.translations) {
      const translations = await this.prepareTranslations(nextSiteId, dto.translations, id);
      const keepLangs = translations.map((row) => row.lang);

      for (const translation of translations) {
        await this.prisma.tagTranslation.upsert({
          where: {
            tagId_lang: {
              tagId: id,
              lang: translation.lang,
            },
          },
          update: {
            name: translation.name,
            slug: translation.slug,
            description: translation.description,
          },
          create: {
            tagId: id,
            lang: translation.lang,
            name: translation.name,
            slug: translation.slug,
            description: translation.description,
          },
        });
      }

      await this.prisma.tagTranslation.deleteMany({
        where: {
          tagId: id,
          lang: { notIn: keepLangs },
        },
      });
    }

    return this.findOne(id);
  }

  async remove(id: string) {
    await this.findOne(id);

    const placesCount = await this.prisma.placeTag.count({ where: { tagId: id } });
    if (placesCount > 0) {
      throw new BadRequestException(
        `Cannot delete tag: it is used by ${placesCount} place(s). Deactivate it instead.`
      );
    }

    const eventsCount = await this.prisma.eventTag.count({ where: { tagId: id } });
    if (eventsCount > 0) {
      throw new BadRequestException(
        `Cannot delete tag: it is used by ${eventsCount} event(s). Deactivate it instead.`
      );
    }

    const collectionsCount = await this.prisma.collectionTag.count({ where: { tagId: id } });
    if (collectionsCount > 0) {
      throw new BadRequestException(
        `Cannot delete tag: it is used by ${collectionsCount} collection(s). Deactivate it instead.`
      );
    }

    await this.prisma.tag.delete({ where: { id } });
    return { message: "Tag deleted successfully" };
  }

  async reorder(scope: TagScopeFilter, updates: Array<{ id: string; sortOrder: number }>) {
    const siteId = scope === "global" ? null : scope;
    const tagIds = updates.map((u) => u.id);
    const tags = await this.prisma.tag.findMany({
      where: { id: { in: tagIds }, siteId },
      select: { id: true },
    });

    if (tags.length !== tagIds.length) {
      throw new BadRequestException("Some tags not found or don't belong to this scope");
    }

    await this.prisma.$transaction(
      updates.map((update) =>
        this.prisma.tag.update({
          where: { id: update.id },
          data: { sortOrder: update.sortOrder },
        })
      )
    );

    return { message: "Tags reordered successfully" };
  }

  /**
   * Autocomplete create-on-type: reuse existing name in scope+lang or insert a new tag.
   * Creates a single DB translation row for that language (name + auto slug).
   */
  async findOrCreateByName(args: {
    siteId: string | null;
    name: string;
    lang: Lang;
  }) {
    const name = args.name.trim();
    if (!name) {
      throw new BadRequestException("Tag name is required");
    }

    const nameMatch: Prisma.TagWhereInput = {
      translations: {
        some: {
          lang: args.lang,
          name: { equals: name, mode: "insensitive" },
        },
      },
    };
    const include = {
      translations: true,
      site: {
        select: {
          id: true,
          slug: true,
          translations: { select: { lang: true, name: true } },
        },
      },
    } as const;

    const exact = await this.prisma.tag.findFirst({
      where: { AND: [this.exactScopeWhere(args.siteId), nameMatch] },
      include,
    });
    if (exact) return exact;

    if (args.siteId) {
      const globalHit = await this.prisma.tag.findFirst({
        where: { AND: [{ siteId: null }, nameMatch] },
        include,
      });
      if (globalHit) return globalHit;
    }

    return this.create({
      siteId: args.siteId,
      translations: [{ lang: args.lang, name, description: null }],
      isActive: true,
    });
  }
}

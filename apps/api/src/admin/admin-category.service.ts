import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { Lang } from "../common/language-code";
import { ERROR_MESSAGES } from "../common/constants/error-messages";
import { generateSlug } from "../slug/slug.helper";
import { alphabeticalInsertIndex, pickDisplayName } from "./alphabetical-sort";

export interface CategoryTranslationInput {
  lang: Lang;
  name: string;
  slug?: string | null;
  description?: string | null;
}

export interface CreateCategoryDto {
  /** null / omitted after normalize = global category */
  siteId?: string | null;
  parentId?: string | null;
  translations: CategoryTranslationInput[];
  isActive?: boolean;
  color?: string | null;
  order?: number;
  kind?: "place" | "service";
}

export interface UpdateCategoryDto {
  siteId?: string | null;
  parentId?: string | null;
  translations?: CategoryTranslationInput[];
  isActive?: boolean;
  color?: string | null;
  order?: number;
  kind?: "place" | "service";
}

/** List filter: global-only, one region, or (legacy) region + globals for public use. */
export type CategoryScopeFilter = "global" | string;

@Injectable()
export class AdminCategoryService {
  constructor(private readonly prisma: PrismaService) {}

  /** Categories usable in a region: that site's rows plus globals. */
  static visibleInSite(siteId: string): Prisma.CategoryWhereInput {
    return { OR: [{ siteId }, { siteId: null }] };
  }

  private scopeWhere(
    scope: CategoryScopeFilter | undefined,
    includeGlobal = false
  ): Prisma.CategoryWhereInput {
    if (!scope || scope === "global") {
      return { siteId: null };
    }
    // Place/event pickers pass siteId only: region rows + globals.
    if (includeGlobal) {
      return { OR: [{ siteId: scope }, { siteId: null }] };
    }
    return { siteId: scope };
  }

  private sameScope(siteId: string | null | undefined, parentSiteId: string | null | undefined) {
    return (siteId ?? null) === (parentSiteId ?? null);
  }

  private exactScopeWhere(siteId: string | null): Prisma.CategoryWhereInput {
    return siteId === null ? { siteId: null } : { siteId };
  }

  private normalizeTranslations(
    rows: CategoryTranslationInput[] | undefined
  ): CategoryTranslationInput[] {
    if (!rows?.length) return [];
    const out: CategoryTranslationInput[] = [];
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
        slug: slugRaw || generateSlug(name) || "category",
        description: row.description?.trim() ? row.description : null,
      });
    }
    return out;
  }

  private async allocateSlug(
    siteId: string | null,
    lang: string,
    baseNameOrSlug: string,
    excludeCategoryId?: string
  ) {
    const base = generateSlug(baseNameOrSlug) || "category";
    let candidate = base;
    let n = 2;
    for (;;) {
      const hit = await this.prisma.categoryTranslation.findFirst({
        where: {
          lang,
          slug: candidate,
          category: {
            AND: [
              this.exactScopeWhere(siteId),
              excludeCategoryId ? { id: { not: excludeCategoryId } } : {},
            ],
          },
        },
        select: { id: true },
      });
      if (!hit) return candidate;
      candidate = `${base}-${n}`;
      n += 1;
      if (n > 200) {
        throw new BadRequestException("Could not allocate a unique category slug in this scope");
      }
    }
  }

  private async prepareTranslations(
    siteId: string | null,
    rows: CategoryTranslationInput[],
    excludeCategoryId?: string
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
      const slug = await this.allocateSlug(
        siteId,
        row.lang,
        row.slug || row.name,
        excludeCategoryId
      );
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
    scope: CategoryScopeFilter | undefined,
    page?: number,
    limit?: number,
    options?: { includeGlobal?: boolean }
  ) {
    const pageNum = page ? parseInt(String(page)) : 1;
    const limitNum = limit ? parseInt(String(limit)) : 10;
    const where = this.scopeWhere(scope, Boolean(options?.includeGlobal));

    const total = await this.prisma.category.count({ where });
    const categories = await this.prisma.category.findMany({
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
        parent: {
          include: {
            translations: true,
          },
        },
      },
      orderBy: [
        { parentId: "asc" },
        { order: "asc" },
        { createdAt: "asc" },
      ],
      skip: (pageNum - 1) * limitNum,
      take: limitNum,
    });

    return {
      categories,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
    };
  }

  async findOne(id: string, expectedSiteId?: string | null) {
    const category = await this.prisma.category.findFirst({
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
        parent: {
          include: {
            translations: true,
          },
        },
        children: {
          include: {
            translations: true,
          },
          orderBy: { order: "asc" },
        },
      },
    });

    if (!category) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_CATEGORY);
    }

    return category;
  }

  async create(dto: CreateCategoryDto) {
    const siteId = dto.siteId && String(dto.siteId).trim() ? dto.siteId.trim() : null;

    if (siteId) {
      const site = await this.prisma.site.findUnique({ where: { id: siteId }, select: { id: true } });
      if (!site) {
        throw new BadRequestException(ERROR_MESSAGES.NOT_FOUND_SITE ?? "Site not found");
      }
    }

    if (dto.parentId) {
      const parent = await this.prisma.category.findFirst({
        where: { id: dto.parentId },
        select: { id: true, siteId: true },
      });
      if (!parent) {
        throw new BadRequestException(ERROR_MESSAGES.NOT_FOUND_PARENT_CATEGORY);
      }
      if (!this.sameScope(siteId, parent.siteId)) {
        throw new BadRequestException(
          "A szülő kategória hatóköre meg kell egyezzen (globális vagy ugyanaz a régió)."
        );
      }
    }

    const parentId = dto.parentId || null;
    const translations = await this.prepareTranslations(siteId, dto.translations);
    let newOrder = dto.order;
    if (newOrder === undefined) {
      const siblings = await this.prisma.category.findMany({
        where: { siteId, parentId },
        include: { translations: { select: { lang: true, name: true } } },
        orderBy: [{ order: "asc" }, { id: "asc" }],
      });
      newOrder = alphabeticalInsertIndex(
        siblings.map((row) => pickDisplayName(row.translations, row.id)),
        pickDisplayName(translations)
      );
      if (siblings.length > 0) {
        await this.prisma.category.updateMany({
          where: { siteId, parentId, order: { gte: newOrder } },
          data: { order: { increment: 1 } },
        });
      }
    }

    return this.prisma.category.create({
      data: {
        siteId,
        parentId,
        isActive: dto.isActive ?? true,
        color: dto.color ?? null,
        kind: dto.kind === "service" ? "service" : "place",
        order: newOrder,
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
        parent: {
          include: {
            translations: true,
          },
        },
      },
    });
  }

  async update(id: string, dto: UpdateCategoryDto) {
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

    if (dto.parentId === id) {
      throw new BadRequestException("Category cannot be its own parent");
    }

    const nextParentId = dto.parentId !== undefined ? dto.parentId || null : existing.parentId;

    if (nextParentId) {
      const parent = await this.prisma.category.findFirst({
        where: { id: nextParentId },
        select: { id: true, siteId: true, parentId: true },
      });
      if (!parent) {
        throw new BadRequestException(ERROR_MESSAGES.NOT_FOUND_PARENT_CATEGORY);
      }
      if (!this.sameScope(nextSiteId, parent.siteId)) {
        throw new BadRequestException(
          "A szülő kategória hatóköre meg kell egyezzen (globális vagy ugyanaz a régió)."
        );
      }
      let currentParentId = parent.parentId;
      while (currentParentId) {
        if (currentParentId === id) {
          throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CATEGORY_CIRCULAR_REFERENCE);
        }
        const currentParent = await this.prisma.category.findFirst({
          where: { id: currentParentId },
          select: { parentId: true },
        });
        currentParentId = currentParent?.parentId || null;
      }
    }

    if (dto.siteId !== undefined && nextSiteId !== existing.siteId && existing.children?.length) {
      // children relation only loaded when findOne includes it — re-check
      const childCount = await this.prisma.category.count({ where: { parentId: id } });
      if (childCount > 0) {
        throw new BadRequestException(
          "Hatókör nem változtatható, amíg van gyermek kategória. Előbb mozgasd vagy töröld a gyermekeket."
        );
      }
    }

    const updateData: Prisma.CategoryUpdateInput = {};
    if (dto.siteId !== undefined) {
      updateData.site = nextSiteId
        ? { connect: { id: nextSiteId } }
        : { disconnect: true };
    }
    if (dto.parentId !== undefined) {
      updateData.parent = nextParentId
        ? { connect: { id: nextParentId } }
        : { disconnect: true };
    }
    if (dto.isActive !== undefined) {
      updateData.isActive = dto.isActive;
    }
    if (dto.color !== undefined) {
      updateData.color = dto.color;
    }
    if (dto.order !== undefined) {
      updateData.order = dto.order;
    }
    if (dto.kind !== undefined) {
      updateData.kind = dto.kind === "service" ? "service" : "place";
    }

    await this.prisma.category.update({
      where: { id },
      data: updateData,
    });

    if (dto.translations) {
      const translations = await this.prepareTranslations(nextSiteId, dto.translations, id);
      const keepLangs = translations.map((row) => row.lang);

      for (const translation of translations) {
        await this.prisma.categoryTranslation.upsert({
          where: {
            categoryId_lang: {
              categoryId: id,
              lang: translation.lang,
            },
          },
          update: {
            name: translation.name,
            slug: translation.slug,
            description: translation.description,
          },
          create: {
            categoryId: id,
            lang: translation.lang,
            name: translation.name,
            slug: translation.slug,
            description: translation.description,
          },
        });
      }

      await this.prisma.categoryTranslation.deleteMany({
        where: {
          categoryId: id,
          lang: { notIn: keepLangs },
        },
      });
    }

    return this.findOne(id);
  }

  async remove(id: string) {
    await this.findOne(id);

    const placesCount = await this.prisma.place.count({
      where: { categoryId: id },
    });

    if (placesCount > 0) {
      throw new BadRequestException(
        `Cannot delete category: it is used by ${placesCount} place(s). Deactivate it instead.`
      );
    }

    await this.prisma.category.delete({
      where: { id },
    });

    return { message: "Category deleted successfully" };
  }

  async reorder(
    scope: CategoryScopeFilter,
    updates: Array<{ id: string; parentId: string | null; order: number }>
  ) {
    const siteId = scope === "global" ? null : scope;
    const categoryIds = updates.map((u) => u.id);
    const categories = await this.prisma.category.findMany({
      where: { id: { in: categoryIds }, siteId },
      select: { id: true },
    });

    if (categories.length !== categoryIds.length) {
      throw new BadRequestException("Some categories not found or don't belong to this scope");
    }

    const parentIds = updates.filter((u) => u.parentId).map((u) => u.parentId!);
    if (parentIds.length > 0) {
      const parents = await this.prisma.category.findMany({
        where: { id: { in: parentIds }, siteId },
        select: { id: true },
      });
      if (parents.length !== parentIds.length) {
        throw new BadRequestException(
          ERROR_MESSAGES.BAD_REQUEST_PARENT_CATEGORIES_NOT_FOUND_OR_NOT_BELONG
        );
      }
    }

    for (const update of updates) {
      if (update.parentId) {
        const parentUpdate = updates.find((u) => u.id === update.parentId);
        if (parentUpdate && parentUpdate.parentId === update.id) {
          throw new BadRequestException("Circular reference detected");
        }
      }
    }

    try {
      await this.prisma.$transaction(
        updates.map((update) =>
          this.prisma.category.update({
            where: { id: update.id },
            data: {
              parentId: update.parentId,
              order: update.order,
            },
          })
        )
      );
    } catch (error: any) {
      if (error.code === "P2025") {
        throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_CATEGORIES_NOT_FOUND_UPDATE);
      }
      throw error;
    }

    return { message: "Categories reordered successfully" };
  }
}

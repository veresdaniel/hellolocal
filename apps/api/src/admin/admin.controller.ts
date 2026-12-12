import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Query,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { UserRole, PlaceRole, FeatureSubscriptionScope } from "@prisma/client";
import { Lang } from "../common/language-code";
import { requireUiLang } from "../common/lang";
import {
  AdminCategoryService,
  CreateCategoryDto,
  UpdateCategoryDto,
} from "./admin-category.service";
import { AdminTagService, CreateTagDto, UpdateTagDto } from "./admin-tag.service";
import {
  AdminPriceBandService,
  CreatePriceBandDto,
  UpdatePriceBandDto,
} from "./admin-priceband.service";
import {
  AdminUsersService,
  UpdateUserRoleDto,
  UpdateUserDto,
  CreateUserDto,
} from "./admin-users.service";
import { AdminTownService, CreateTownDto, UpdateTownDto } from "./admin-town.service";
import { AdminPlaceService, CreatePlaceDto, UpdatePlaceDto } from "./admin-place.service";
import { PlaceUpsellService } from "../entitlements/place-upsell.service";
import { EntitlementsService } from "../entitlements/entitlements.service";
import { AdminLegalService, CreateLegalPageDto, UpdateLegalPageDto } from "./admin-legal.service";
import {
  AdminStaticPageService,
  CreateStaticPageDto,
  UpdateStaticPageDto,
} from "./admin-static-page.service";
import { AdminSiteService, CreateSiteDto, UpdateSiteDto } from "./admin-site.service";
import { AdminAppSettingsService, AppSettingDto } from "./admin-app-settings.service";
import { AdminEventService, CreateEventDto, UpdateEventDto } from "./admin-event.service";
import { AdminEventLogService, EventLogFilterDto } from "../event-log/admin-eventlog.service";
import { AdminBrandService, CreateBrandDto, UpdateBrandDto } from "./admin-brand.service";
import {
  AdminSiteInstanceService,
  CreateSiteInstanceDto,
  UpdateSiteInstanceDto,
} from "./admin-site-instance.service";
import {
  AdminSiteMembershipService,
  CreateSiteMembershipDto,
  UpdateSiteMembershipDto,
} from "./admin-site-membership.service";
import {
  AdminPlaceMembershipService,
  CreatePlaceMembershipDto,
  UpdatePlaceMembershipDto,
} from "./admin-place-membership.service";
import { AdminAccessService, type CreateAccessGrantDto } from "./admin-access.service";
import { AdminSubscriptionService, UpdateSubscriptionDto } from "./admin-subscription.service";
import { AdminGalleryService, CreateGalleryDto, UpdateGalleryDto } from "./admin-gallery.service";
import { AdminPriceListService, UpdatePriceListDto } from "./admin-price-list.service";
import {
  AdminCollectionService,
  CreateCollectionDto,
  UpdateCollectionDto,
  CreateCollectionItemDto,
  UpdateCollectionItemDto,
} from "./admin-collection.service";
import {
  AdminFeatureSubscriptionService,
  CreateFeatureSubscriptionDto,
  UpdateFeatureSubscriptionDto,
} from "./admin-feature-subscription.service";
import {
  AdminFloorplanService,
  CreateFloorplanDto,
  UpdateFloorplanDto,
} from "./admin-floorplan.service";
import {
  AdminFloorplanPinService,
  CreateFloorplanPinDto,
  UpdateFloorplanPinDto,
} from "./admin-floorplan-pin.service";
import { RbacService } from "../auth/rbac.service";
import { canEditCopy, siteSettingBlockedForOwner, SITE_OWNER_STRIPPED_FIELDS } from "../auth/copy-access";
import { TwoFactorService } from "../two-factor/two-factor.service";
import { PrismaService } from "../prisma/prisma.service";
import { VisitorLadderService } from "../visitor-ladder/visitor-ladder.service";
import { PlatformSettingsService } from "../platform-settings/platform-settings.service";
import { FacebookOgScrapeService } from "../seo/facebook-og-scrape.service";
import { ERROR_MESSAGES } from "../common/constants/error-messages";
import { geocodeQuery } from "./geocode";
import {
  generateCreateDescription,
  generateUpdateDescription,
  generateDeleteDescription,
} from "./event-log.helper";

/**
 * Admin controller for CRUD operations on all entities.
 * All endpoints require JWT authentication and appropriate role.
 *
 * Currently, all endpoints are accessible to admin and editor roles.
 * In the future, more granular permissions can be added.
 */
@Controller("/api/admin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly categoryService: AdminCategoryService,
    private readonly tagService: AdminTagService,
    private readonly priceBandService: AdminPriceBandService,
    private readonly usersService: AdminUsersService,
    private readonly townService: AdminTownService,
    private readonly placeService: AdminPlaceService,
    private readonly legalService: AdminLegalService,
    private readonly staticPageService: AdminStaticPageService,
    private readonly siteService: AdminSiteService,
    private readonly appSettingsService: AdminAppSettingsService,
    private readonly eventService: AdminEventService,
    private readonly eventLogService: AdminEventLogService,
    private readonly brandService: AdminBrandService,
    private readonly siteInstanceService: AdminSiteInstanceService,
    private readonly siteMembershipService: AdminSiteMembershipService,
    private readonly placeMembershipService: AdminPlaceMembershipService,
    private readonly accessService: AdminAccessService,
    private readonly subscriptionService: AdminSubscriptionService,
    private readonly galleryService: AdminGalleryService,
    private readonly priceListService: AdminPriceListService,
    private readonly collectionService: AdminCollectionService,
    private readonly featureSubscriptionService: AdminFeatureSubscriptionService,
    private readonly floorplanService: AdminFloorplanService,
    private readonly floorplanPinService: AdminFloorplanPinService,
    private readonly placeUpsellService: PlaceUpsellService,
    private readonly entitlementsService: EntitlementsService,
    private readonly rbacService: RbacService,
    private readonly twoFactorService: TwoFactorService,
    private readonly platformSettingsService: PlatformSettingsService,
    private readonly visitorLadderService: VisitorLadderService,
    private readonly facebookOgScrapeService: FacebookOgScrapeService
  ) {}

  @Post("/reorder")
  async reorderList(
    @Body() body: { entity?: string; ids?: string[] },
    @CurrentUser() user: { id: string; role: UserRole }
  ) {
    const entity = String(body.entity || "");
    const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string" && id) : [];
    const fields: Record<string, { model: string; field: "sortOrder" | "order"; scoped: boolean }> = {
      site: { model: "site", field: "sortOrder", scoped: false },
      town: { model: "town", field: "sortOrder", scoped: true },
      event: { model: "event", field: "sortOrder", scoped: true },
      tag: { model: "tag", field: "sortOrder", scoped: true },
      priceBand: { model: "priceBand", field: "sortOrder", scoped: true },
      legalPage: { model: "legalPage", field: "sortOrder", scoped: true },
      staticPage: { model: "staticPage", field: "sortOrder", scoped: true },
      gallery: { model: "gallery", field: "sortOrder", scoped: true },
      collection: { model: "collection", field: "order", scoped: false },
      product: { model: "product", field: "sortOrder", scoped: true },
      platformGuide: { model: "platformGuide", field: "sortOrder", scoped: false },
    };
    const spec = fields[entity];
    if (!spec || ids.length < 2) throw new BadRequestException("reorder_invalid");
    if ((entity === "site" || entity === "collection") && user.role !== UserRole.superadmin && user.role !== UserRole.admin) {
      throw new ForbiddenException("Reorder is outside your access");
    }
    const delegate = (this.prisma as unknown as Record<string, {
      findMany: (args: object) => Promise<Array<{ id: string; siteId?: string | null }>>;
      update: (args: object) => Promise<unknown>;
    }>)[spec.model];
    const where: { id?: { in: string[] }; siteId?: string | null } = {};
    if (spec.scoped) {
      const sample = await delegate.findMany({ where: { id: ids[0] }, select: { id: true, siteId: true } });
      // Keep null for global-scoped catalogs (e.g. global tags); do not widen to all rows.
      where.siteId = sample[0]?.siteId ?? null;
    }
    const current = await delegate.findMany({
      where,
      select: { id: true },
      orderBy: [{ [spec.field]: "asc" }, { id: "asc" }],
    });
    const allowed = new Set(current.map((row) => row.id));
    if (ids.some((id) => !allowed.has(id))) throw new BadRequestException("reorder_mismatch");
    const moved = new Set(ids);
    const start = current.findIndex((row) => moved.has(row.id));
    const rest = current.filter((row) => !moved.has(row.id)).map((row) => row.id);
    const next = [...rest.slice(0, Math.max(0, start)), ...ids, ...rest.slice(Math.max(0, start))];
    for (let index = 0; index < next.length; index++) {
      await delegate.update({ where: { id: next[index] }, data: { [spec.field]: index } });
    }
    return { ok: true };
  }

  // ==================== Categories ====================

  @Get("/categories")
  async getCategories(
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] },
    @Query("siteId") siteIdParam?: string,
    @Query("scope") scopeParam?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ) {
    const exclusive = scopeParam != null && String(scopeParam).trim() !== "";
    const scope = await this.resolveCategoryScope(user, scopeParam, siteIdParam);
    const pageNum = page ? parseInt(page, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    // Admin Categories page sends scope=… (exclusive). Place forms send only siteId → include globals.
    return this.categoryService.findAll(scope, pageNum, limitNum, {
      includeGlobal: !exclusive && scope !== "global",
    });
  }

  @Get("/categories/:id")
  async getCategory(
    @Param("id") id: string,
    @CurrentUser() user: { id: string; role: UserRole }
  ) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: { siteId: true },
    });
    if (!category) throw new NotFoundException("Category not found");
    if (category.siteId) {
      await this.rbacService.assertReadableSite(user.id, category.siteId);
    } else if (user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can manage global categories");
    }
    return this.categoryService.findOne(id);
  }

  @Post("/categories")
  @Roles(UserRole.superadmin)
  async createCategory(
    @Body() dto: CreateCategoryDto & { tenantId?: string },
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    // Legacy clients sent tenantId; prefer siteId. Explicit null/"" = global.
    if (dto.siteId === undefined && dto.tenantId !== undefined) {
      dto.siteId = dto.tenantId;
    }
    if (dto.siteId !== undefined && dto.siteId !== null && !String(dto.siteId).trim()) {
      dto.siteId = null;
    }
    if (dto.siteId) {
      await this.rbacService.assertReadableSite(user.id, dto.siteId);
    }
    const result = await this.categoryService.create(dto);

    const description = generateCreateDescription("category", result.translations, {
      isActive: result.isActive,
    });
    if (result.siteId) {
      await this.eventLogService
        .create({
          siteId: result.siteId,
          userId: user.id,
          action: "create",
          entityType: "category",
          entityId: result.id,
          description,
        })
        .catch((err) => console.error("Failed to log create category:", err));
    }

    return result;
  }

  @Put("/categories/:id")
  @Roles(UserRole.superadmin)
  async updateCategory(
    @Param("id") id: string,
    @Body() dto: UpdateCategoryDto & { tenantId?: string },
    @Query("siteId") _siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    if (dto.siteId === undefined && dto.tenantId !== undefined) {
      dto.siteId = dto.tenantId;
    }
    if (dto.siteId !== undefined && dto.siteId !== null && !String(dto.siteId).trim()) {
      dto.siteId = null;
    }
    if (dto.siteId) {
      await this.rbacService.assertReadableSite(user.id, dto.siteId);
    }
    const oldCategory = await this.categoryService.findOne(id);
    if (oldCategory.siteId) {
      await this.rbacService.assertReadableSite(user.id, oldCategory.siteId);
    }
    const result = await this.categoryService.update(id, dto);

    const description = generateUpdateDescription(
      "category",
      result.translations,
      {
        translations: oldCategory.translations,
        isActive: oldCategory.isActive,
        color: oldCategory.color,
        order: oldCategory.order,
      },
      {
        translations: result.translations,
        isActive: result.isActive,
        color: result.color,
        order: result.order,
      }
    );
    const logSiteId = result.siteId || oldCategory.siteId;
    if (logSiteId) {
      await this.eventLogService
        .create({
          siteId: logSiteId,
          userId: user.id,
          action: "update",
          entityType: "category",
          entityId: id,
          description,
        })
        .catch((err) => console.error("Failed to log update category:", err));
    }

    return result;
  }

  @Delete("/categories/:id")
  @Roles(UserRole.superadmin)
  async deleteCategory(
    @Param("id") id: string,
    @Query("siteId") _siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    const category = await this.categoryService.findOne(id);
    if (category.siteId) {
      await this.rbacService.assertReadableSite(user.id, category.siteId);
    }
    const result = await this.categoryService.remove(id);

    const description = generateDeleteDescription("category", category.translations);
    if (category.siteId) {
      await this.eventLogService
        .create({
          siteId: category.siteId,
          userId: user.id,
          action: "delete",
          entityType: "category",
          entityId: id,
          description,
        })
        .catch((err) => console.error("Failed to log delete category:", err));
    }

    return result;
  }

  @Put("/categories/reorder")
  @Roles(UserRole.superadmin)
  async reorderCategories(
    @Body()
    body: {
      siteId?: string | null;
      scope?: string;
      updates: Array<{ id: string; parentId: string | null; order: number }>;
    },
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    const scope = await this.resolveCategoryScope(user, body.scope, body.siteId ?? undefined);
    return this.categoryService.reorder(scope, body.updates);
  }

  // ==================== Tags ====================

  @Get("/tags")
  async getTags(
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] },
    @Query("siteId") siteIdParam?: string,
    @Query("scope") scopeParam?: string,
    @Query("page") pageParam?: string,
    @Query("limit") limitParam?: string
  ) {
    const exclusive = scopeParam != null && String(scopeParam).trim() !== "";
    const scope = await this.resolveCategoryScope(user, scopeParam, siteIdParam);
    const page = pageParam ? parseInt(pageParam, 10) : undefined;
    const limit = limitParam ? parseInt(limitParam, 10) : undefined;
    // Tags admin page sends scope=… (exclusive). Place/event forms send only siteId → include globals.
    return this.tagService.findAll(scope, page, limit, {
      includeGlobal: !exclusive && scope !== "global",
    });
  }

  @Get("/tags/:id")
  async getTag(
    @Param("id") id: string,
    @CurrentUser() user: { id: string; role: UserRole }
  ) {
    const tag = await this.prisma.tag.findUnique({
      where: { id },
      select: { siteId: true },
    });
    if (!tag) throw new NotFoundException("Tag not found");
    if (tag.siteId) {
      await this.rbacService.assertReadableSite(user.id, tag.siteId);
    } else if (user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can manage global tags");
    }
    return this.tagService.findOne(id);
  }

  @Post("/tags")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async createTag(
    @Body() dto: CreateTagDto & { tenantId?: string },
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    if (dto.siteId === undefined && dto.tenantId !== undefined) {
      dto.siteId = dto.tenantId;
    }
    if (dto.siteId !== undefined && dto.siteId !== null && !String(dto.siteId).trim()) {
      dto.siteId = null;
    }
    // Default create scope: selected/first region; explicit null stays global (superadmin).
    if (dto.siteId === undefined) {
      dto.siteId = user.siteIds[0] || null;
    }
    if (dto.siteId === null && user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can create global tags");
    }
    if (dto.siteId) {
      await this.rbacService.assertReadableSite(user.id, dto.siteId);
    }
    const result = await this.tagService.create(dto);

    const description = generateCreateDescription("tag", result.translations, {
      isActive: result.isActive,
    });
    if (result.siteId) {
      await this.eventLogService
        .create({
          siteId: result.siteId,
          userId: user.id,
          action: "create",
          entityType: "tag",
          entityId: result.id,
          description,
        })
        .catch((err) => console.error("Failed to log create tag:", err));
    }

    return result;
  }

  /** Autocomplete create-on-type: reuse existing name in scope or insert a new tag. */
  @Post("/tags/find-or-create")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async findOrCreateTag(
    @Body() body: { siteId?: string | null; name?: string; lang?: string },
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    let siteId: string | null =
      body.siteId === undefined
        ? user.siteIds[0] || null
        : body.siteId && String(body.siteId).trim()
          ? String(body.siteId).trim()
          : null;
    if (siteId === null && user.role !== UserRole.superadmin) {
      // Editors without a region cannot mint globals — fall back to first site if any.
      siteId = user.siteIds[0] || null;
      if (siteId === null) {
        throw new ForbiddenException("Only a superadmin can create global tags");
      }
    }
    if (siteId) {
      await this.rbacService.assertReadableSite(user.id, siteId);
    }
    const lang = ((body.lang || "hu").split("-")[0] || "hu") as Lang;
    return this.tagService.findOrCreateByName({
      siteId,
      name: String(body.name || ""),
      lang,
    });
  }

  @Put("/tags/reorder")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async reorderTags(
    @Body() body: { scope?: string; siteId?: string | null; updates?: Array<{ id: string; sortOrder: number }> },
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    const scope = await this.resolveCategoryScope(user, body.scope, body.siteId ?? undefined);
    if (scope === "global" && user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can reorder global tags");
    }
    return this.tagService.reorder(scope, Array.isArray(body.updates) ? body.updates : []);
  }

  @Put("/tags/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async updateTag(
    @Param("id") id: string,
    @Body() dto: UpdateTagDto & { tenantId?: string },
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    if (dto.siteId === undefined && dto.tenantId !== undefined) {
      dto.siteId = dto.tenantId;
    }
    if (dto.siteId !== undefined && dto.siteId !== null && !String(dto.siteId).trim()) {
      dto.siteId = null;
    }
    const oldTag = await this.tagService.findOne(id);
    if (oldTag.siteId) {
      await this.rbacService.assertReadableSite(user.id, oldTag.siteId);
    } else if (user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can manage global tags");
    }
    if (dto.siteId === null && user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can move tags to global");
    }
    if (dto.siteId) {
      await this.rbacService.assertReadableSite(user.id, dto.siteId);
    }
    const result = await this.tagService.update(id, dto);

    const description = generateUpdateDescription(
      "tag",
      result.translations,
      {
        translations: oldTag.translations,
        isActive: oldTag.isActive,
      },
      {
        translations: result.translations,
        isActive: result.isActive,
      }
    );
    const logSiteId = result.siteId || oldTag.siteId;
    if (logSiteId) {
      await this.eventLogService
        .create({
          siteId: logSiteId,
          userId: user.id,
          action: "update",
          entityType: "tag",
          entityId: id,
          description,
        })
        .catch((err) => console.error("Failed to log update tag:", err));
    }

    return result;
  }

  @Delete("/tags/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async deleteTag(
    @Param("id") id: string,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    const tag = await this.tagService.findOne(id);
    if (tag.siteId) {
      await this.rbacService.assertReadableSite(user.id, tag.siteId);
    } else if (user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can manage global tags");
    }
    const result = await this.tagService.remove(id);

    const description = generateDeleteDescription("tag", tag.translations);
    if (tag.siteId) {
      await this.eventLogService
        .create({
          siteId: tag.siteId,
          userId: user.id,
          action: "delete",
          entityType: "tag",
          entityId: id,
          description,
        })
        .catch((err) => console.error("Failed to log delete tag:", err));
    }

    return result;
  }

  // ==================== Price Bands ====================

  @Get("/price-bands")
  async getPriceBands(
    @Query("siteId") siteIdParam: string | undefined,
    @Query("page") pageParam: string | undefined,
    @Query("limit") limitParam: string | undefined,
    @CurrentUser() user: { siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    const page = pageParam ? parseInt(pageParam, 10) : undefined;
    const limit = limitParam ? parseInt(limitParam, 10) : undefined;
    return this.priceBandService.findAll(siteId, page, limit);
  }

  @Get("/price-bands/:id")
  async getPriceBand(@Param("id") id: string, @CurrentUser() user: { siteIds: string[] }) {
    const siteId = user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    return this.priceBandService.findOne(id, siteId);
  }

  @Post("/price-bands")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async createPriceBand(
    @Body() dto: CreatePriceBandDto,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    if (!dto.siteId) {
      dto.siteId = user.siteIds[0];
    }
    if (!user.siteIds.includes(dto.siteId)) {
      throw new Error("User does not have access to this site");
    }
    const result = await this.priceBandService.create(dto);

    // Log the action with detailed description
    const description = generateCreateDescription("price band", result.translations, {
      isActive: result.isActive,
    });
    await this.eventLogService
      .create({
        siteId: dto.siteId,
        userId: user.id,
        action: "create",
        entityType: "priceBand",
        entityId: result.id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Put("/price-bands/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async updatePriceBand(
    @Param("id") id: string,
    @Body() dto: UpdatePriceBandDto,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    // Get old data for comparison
    const oldPriceBand = await this.priceBandService.findOne(id, siteId);
    const result = await this.priceBandService.update(id, siteId, dto);

    // Log the action with detailed description
    const description = generateUpdateDescription(
      "price band",
      result.translations,
      {
        translations: oldPriceBand.translations,
        isActive: oldPriceBand.isActive,
      },
      {
        translations: result.translations,
        isActive: result.isActive,
      }
    );
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "update",
        entityType: "priceBand",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Delete("/price-bands/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async deletePriceBand(
    @Param("id") id: string,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    // Get price band data before deletion for logging
    const priceBand = await this.priceBandService.findOne(id, siteId);
    const result = await this.priceBandService.remove(id, siteId);

    // Log the action with detailed description
    const description = generateDeleteDescription("price band", priceBand.translations);
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "delete",
        entityType: "priceBand",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  // ==================== Towns ====================

  @Get("/geocode")
  async geocode(@Query("q") q?: string) {
    const query = q?.trim() || "";
    if (query.length < 3) {
      throw new BadRequestException("A name or address is required");
    }
    const hit = await geocodeQuery(query);
    if (!hit) {
      throw new NotFoundException("No coordinates for that name");
    }
    return hit;
  }

  @Get("/towns")
  async getTowns(
    @Query("siteId") siteIdParam: string | undefined,
    @Query("page") pageParam: string | undefined,
    @Query("limit") limitParam: string | undefined,
    @Query("includeStandalone") includeStandaloneParam: string | undefined,
    @Query("standaloneOnly") standaloneOnlyParam: string | undefined,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const standaloneOnly =
      standaloneOnlyParam === "1" || standaloneOnlyParam === "true";
    const includeStandalone =
      includeStandaloneParam === "1" || includeStandaloneParam === "true";
    const scope = await this.rbacService.getContentScope(user.id);
    if (!this.rbacService.canListTowns(scope)) {
      throw new ForbiddenException("Towns are outside your access");
    }
    const siteId = standaloneOnly ? null : siteIdParam || null;
    if (!scope.unrestricted) {
      const page = pageParam ? parseInt(pageParam, 10) : undefined;
      const limit = limitParam ? parseInt(limitParam, 10) : undefined;
      return this.townService.findAll(siteIdParam && !standaloneOnly ? siteIdParam : siteId, page, limit, {
        includeStandalone,
        standaloneOnly: scope.unrestricted ? standaloneOnly : false,
        accessWhere: this.rbacService.townWhere(scope),
      });
    }
    if (!standaloneOnly && siteId && !user.siteIds.includes(siteId) && !scope.unrestricted) {
      throw new ForbiddenException("User does not have access to this site");
    }
    const page = pageParam ? parseInt(pageParam, 10) : undefined;
    const limit = limitParam ? parseInt(limitParam, 10) : undefined;
    // No region selected: every town, including those without a region.
    return this.townService.findAll(siteId, page, limit, {
      includeStandalone,
      standaloneOnly,
      all: !standaloneOnly && !siteId,
    });
  }

  @Get("/towns/:id")
  async getTown(
    @Param("id") id: string,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const town = await this.rbacService.requireTown(user.id, id);
    return this.townService.findOne(id, town.siteId);
  }

  @Post("/towns")
  @Roles(UserRole.superadmin)
  async createTown(
    @Body() dto: CreateTownDto,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    if (user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can create a town");
    }
    // Region (siteId) is optional. Empty string → null (standalone town).
    const regionId = dto.siteId && String(dto.siteId).trim() ? dto.siteId : null;
    if (regionId && !user.siteIds.includes(regionId) && user.role !== UserRole.superadmin) {
      throw new Error("User does not have access to this site");
    }
    dto.siteId = regionId;
    const result = await this.townService.create(dto);

    const description = generateCreateDescription("town", result.translations);
    if (regionId) {
      await this.eventLogService
        .create({
          siteId: regionId,
          userId: user.id,
          action: "create",
          entityType: "town",
          entityId: result.id,
          description,
        })
        .catch((err) => console.error("Failed to log:", err));
    }

    return result;
  }

  @Put("/towns/:id")
  @Roles(UserRole.superadmin)
  async updateTown(
    @Param("id") id: string,
    @Body() dto: UpdateTownDto,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    if (user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can edit a town");
    }
    const visible = await this.rbacService.assertTownContentEditor(user.id, id);
    const contextSiteId = siteIdParam || visible.siteId || null;
    if (dto.siteId !== undefined && user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can move a town between regions");
    }
    if (dto.siteId !== undefined) {
      dto.siteId = dto.siteId && String(dto.siteId).trim() ? dto.siteId : null;
    }

    const oldTown = await this.townService.findOne(id, contextSiteId);
    const result = await this.townService.update(id, contextSiteId, dto);

    const description = generateUpdateDescription(
      "town",
      result.translations,
      {
        translations: oldTown.translations,
      },
      {
        translations: result.translations,
      }
    );
    const logSiteId = result.siteId || contextSiteId;
    if (logSiteId) {
      await this.eventLogService
        .create({
          siteId: logSiteId,
          userId: user.id,
          action: "update",
          entityType: "town",
          entityId: id,
          description,
        })
        .catch((err) => console.error("Failed to log:", err));
    }

    return result;
  }

  @Delete("/towns/:id")
  @Roles(UserRole.superadmin)
  async deleteTown(
    @Param("id") id: string,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    if (user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can delete a town");
    }
    const visible = await this.rbacService.assertTownDeletable(user.id, id);
    const contextSiteId = siteIdParam || visible.siteId || null;
    const town = await this.townService.findOne(id, contextSiteId);
    const result = await this.townService.remove(id, contextSiteId);

    const description = generateDeleteDescription("town", town.translations);
    const logSiteId = town.siteId || contextSiteId;
    if (logSiteId) {
      await this.eventLogService
        .create({
          siteId: logSiteId,
          userId: user.id,
          action: "delete",
          entityType: "town",
          entityId: id,
          description,
        })
        .catch((err) => console.error("Failed to log:", err));
    }

    return result;
  }

  // ==================== Places ====================

  @Get("/places")
  async getPlaces(
    @Query("siteId") siteIdParam: string | undefined,
    @Query("page") pageParam: string | undefined,
    @Query("limit") limitParam: string | undefined,
    @Query("townId") townIdParam: string | undefined,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const scope = await this.rbacService.getContentScope(user.id);
    if (!this.rbacService.canListPlaces(scope)) {
      throw new ForbiddenException("Places are outside your access");
    }
    const siteId = siteIdParam || (scope.unrestricted ? user.siteIds[0] : null);
    if (scope.unrestricted && !siteId) {
      throw new BadRequestException("User has no associated site");
    }
    const page = pageParam ? parseInt(pageParam, 10) : undefined;
    const limit = limitParam ? parseInt(limitParam, 10) : undefined;
    return this.placeService.findAll(
      siteId,
      page,
      limit,
      townIdParam || undefined,
      this.rbacService.placeWhere(scope)
    );
  }

  @Post("/places/reorder")
  async reorderPlaces(
    @Body() body: { siteId?: string; townId?: string; ids?: string[] },
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const scope = await this.rbacService.getContentScope(user.id);
    if (!this.rbacService.canListPlaces(scope)) {
      throw new ForbiddenException("Places are outside your access");
    }
    const siteId = body.siteId || (scope.unrestricted ? user.siteIds[0] : null);
    return this.placeService.reorder(
      siteId,
      body.townId || undefined,
      Array.isArray(body.ids) ? body.ids : [],
      this.rbacService.placeWhere(scope)
    );
  }

  @Get("/places/:id")
  async getPlace(
    @Param("id") id: string,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const place = await this.rbacService.requirePlace(user.id, id);
    return this.placeService.findOne(id, place.siteId);
  }

  @Get("/places/:id/upsell-state")
  async getPlaceUpsellState(
    @Param("id") id: string,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }

    const place = await this.placeService.findOne(id, siteId);
    // Extract all images from galleries and count them
    const galleryImages = (place.galleries || []).flatMap((gallery: any) => {
      try {
        const images =
          typeof gallery.images === "string" ? JSON.parse(gallery.images) : gallery.images;
        return Array.isArray(images) ? images : [];
      } catch {
        return [];
      }
    });
    const currentImageCount = galleryImages.length + (place.heroImage ? 1 : 0);

    return this.placeUpsellService.getPlaceUpsellState(
      siteId,
      id,
      place.plan,
      place.isFeatured || false,
      currentImageCount,
      place.galleryLimitOverride
    );
  }

  @Post("/places")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async createPlace(
    @Body() dto: CreatePlaceDto,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const scope = await this.rbacService.getContentScope(user.id);
    const body = dto as CreatePlaceDto & { tenantId?: string };
    if (!body.siteId && body.tenantId) body.siteId = body.tenantId;
    const townId = body.townId || null;
    const town = townId
      ? await this.prisma.town.findUnique({
          where: { id: townId },
          select: { siteId: true },
        })
      : null;
    const townSiteId = town?.siteId || null;
    if (!body.siteId) {
      body.siteId =
        townSiteId ||
        user.siteIds[0] ||
        scope.regionEditorSiteIds[0] ||
        scope.placeSiteIds[0];
    }
    if (townId && scope.townIds.includes(townId) && !townSiteId && !scope.unrestricted) {
      throw new BadRequestException("Ehhez a településhez előbb régió kell, utána lehet helyet felvenni.");
    }
    const townAdmin = Boolean(townId && townSiteId && scope.townIds.includes(townId));
    const customer =
      !scope.unrestricted &&
      !(body.siteId && scope.regionEditorSiteIds.includes(body.siteId)) &&
      !townAdmin &&
      scope.placeIds.length > 0;
    if (customer && townId && !townSiteId) {
      throw new BadRequestException("Ehhez a településhez előbb régió kell, utána lehet helyet felvenni.");
    }
    if (townAdmin && !scope.unrestricted && !scope.regionEditorSiteIds.includes(townSiteId!)) {
      body.siteId = townSiteId!;
    } else if (customer && townSiteId) {
      body.siteId = townSiteId;
    }
    const allowed =
      scope.unrestricted ||
      (body.siteId && scope.regionEditorSiteIds.includes(body.siteId)) ||
      (townAdmin && body.siteId === townSiteId) ||
      (customer && Boolean(townSiteId) && scope.placeSiteIds.includes(townSiteId!) && body.siteId === townSiteId);
    if (!body.siteId || !allowed) {
      throw new ForbiddenException("You cannot create a place outside your region or town");
    }
    if (customer) body.ownerId = user.id;
    const result = await this.placeService.create(body, user.id);
    if (customer) {
      await this.prisma.placeMembership.create({
        data: { placeId: result.id, userId: user.id, role: PlaceRole.owner },
      });
    }

    // Log the action with detailed description
    const description = generateCreateDescription("place", result.translations, {
      isActive: result.isActive,
      plan: result.plan,
      isFeatured: result.isFeatured,
    });
    await this.eventLogService
      .create({
        siteId: dto.siteId,
        userId: user.id,
        action: "create",
        entityType: "place",
        entityId: result.id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Put("/places/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async updatePlace(
    @Param("id") id: string,
    @Body() dto: UpdatePlaceDto,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const visible = await this.rbacService.assertPlaceContentEditor(user.id, id);
    const siteId = visible.siteId;
    if (dto.townId) {
      const scope = await this.rbacService.getContentScope(user.id);
      if (!scope.unrestricted && !scope.regionEditorSiteIds.includes(siteId)) {
        const town = await this.prisma.town.findUnique({
          where: { id: dto.townId },
          select: { id: true, siteId: true },
        });
        if (!town || town.siteId !== siteId) {
          throw new ForbiddenException("A településnek a hely régiójához kell tartoznia.");
        }
        if (scope.townIds.length > 0 && !scope.townIds.includes(town.id)) {
          throw new ForbiddenException("Csak a saját településedhez tartozhat a hely.");
        }
      }
    }
    // Get old data for comparison
    const oldPlace = await this.placeService.findOne(id, siteId);
    const result = await this.placeService.update(id, siteId, dto, user.id);

    // Log the action with detailed description
    const description = generateUpdateDescription(
      "place",
      result.translations,
      {
        translations: oldPlace.translations,
        isActive: oldPlace.isActive,
        plan: oldPlace.plan,
        isFeatured: oldPlace.isFeatured,
        categoryId: oldPlace.categoryId,
        townId: oldPlace.townId,
        priceBandId: oldPlace.priceBandId,
      },
      {
        translations: result.translations,
        isActive: result.isActive,
        plan: result.plan,
        isFeatured: result.isFeatured,
        categoryId: result.categoryId,
        townId: result.townId,
        priceBandId: result.priceBandId,
      }
    );
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "update",
        entityType: "place",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Delete("/places/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async deletePlace(
    @Param("id") id: string,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const visible = await this.rbacService.assertPlaceContentEditor(user.id, id);
    const siteId = visible.siteId;
    // Get place data before deletion for logging
    const place = await this.placeService.findOne(id, siteId);
    const result = await this.placeService.remove(id, siteId, user.id);

    // Log the action with detailed description
    const description = generateDeleteDescription("place", place.translations);
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "delete",
        entityType: "place",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  // ==================== Place Price List ====================

  @Get("/places/:placeId/pricelist")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async getPlacePriceList(
    @Param("placeId") placeId: string,
    @Query("siteId") siteIdParam: string | undefined,
    @Query("lang") langParam: string | undefined,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    return this.priceListService.getPriceList(placeId, siteId, langParam || "hu", user.id);
  }

  @Put("/places/:placeId/pricelist")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async updatePlacePriceList(
    @Param("placeId") placeId: string,
    @Query("siteId") siteIdParam: string | undefined,
    @Body() dto: UpdatePriceListDto,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    const result = await this.priceListService.upsertPriceList(placeId, siteId, dto, user.id);

    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "update",
        entityType: "placePriceList",
        entityId: placeId,
        description: `Updated price list for place`,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  // ==================== Legal Pages ====================

  @Get("/legal-pages")
  async getLegalPages(
    @CurrentUser() user: { siteIds: string[] },
    @Query("siteId") siteIdParam?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    const pageNum = page ? parseInt(page, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.legalService.findAll(siteId, pageNum, limitNum);
  }

  @Get("/legal-pages/:id")
  async getLegalPage(
    @Param("id") id: string,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    return this.legalService.findOne(id, siteId);
  }

  @Get("/legal-pages/key/:key")
  async getLegalPageByKey(
    @Param("key") key: string,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    return this.legalService.findByKey(key, siteId);
  }

  @Post("/legal-pages")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async createLegalPage(
    @Body() dto: CreateLegalPageDto,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    if (!dto.siteId) {
      dto.siteId = user.siteIds[0];
    }
    if (!user.siteIds.includes(dto.siteId)) {
      throw new Error("User does not have access to this site");
    }
    const result = await this.legalService.create(dto);

    // Log the action with detailed description
    const description = generateCreateDescription(
      "legal page",
      result.translations.map((t) => ({ lang: t.lang, name: t.title })),
      { pageKey: result.key }
    );
    await this.eventLogService
      .create({
        siteId: dto.siteId,
        userId: user.id,
        action: "create",
        entityType: "legalPage",
        entityId: result.id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Put("/legal-pages/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async updateLegalPage(
    @Param("id") id: string,
    @Body() dto: UpdateLegalPageDto,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    // Get old data for comparison
    const oldLegalPage = await this.legalService.findOne(id, siteId);
    const result = await this.legalService.update(id, siteId, dto);

    // Log the action with detailed description
    const description = generateUpdateDescription(
      "legal page",
      result.translations.map((t) => ({ lang: t.lang, name: t.title })),
      {
        translations: oldLegalPage.translations.map((t) => ({ lang: t.lang, name: t.title })),
      },
      {
        translations: result.translations,
      }
    );
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "update",
        entityType: "legalPage",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Delete("/legal-pages/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async deleteLegalPage(
    @Param("id") id: string,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    // Get legal page data before deletion for logging
    const legalPage = await this.legalService.findOne(id, siteId);
    const result = await this.legalService.remove(id, siteId);

    // Log the action with detailed description
    const description = generateDeleteDescription(
      "legal page",
      legalPage.translations.map((t) => ({ lang: t.lang, name: t.title }))
    );
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "delete",
        entityType: "legalPage",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  // ==================== Static Pages ====================

  @Get("/static-pages")
  async getStaticPages(
    @CurrentUser() user: { siteIds: string[] },
    @Query("siteId") siteIdParam?: string,
    @Query("category") category?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    const pageNum = page ? parseInt(page, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.staticPageService.findAll(siteId, category as any, pageNum, limitNum);
  }

  @Get("/static-pages/:id")
  async getStaticPage(
    @Param("id") id: string,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    return this.staticPageService.findOne(id, siteId);
  }

  @Post("/static-pages")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async createStaticPage(
    @Body() dto: CreateStaticPageDto,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    if (!dto.siteId) {
      dto.siteId = user.siteIds[0];
    }
    if (!user.siteIds.includes(dto.siteId)) {
      throw new Error("User does not have access to this site");
    }
    const result = await this.staticPageService.create(dto);

    // Log the action with detailed description
    const description = generateCreateDescription(
      "static page",
      result.translations.map((t) => ({ lang: t.lang, name: t.title })),
      { category: result.category, isActive: result.isActive }
    );
    await this.eventLogService
      .create({
        siteId: dto.siteId,
        userId: user.id,
        action: "create",
        entityType: "staticPage",
        entityId: result.id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Put("/static-pages/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async updateStaticPage(
    @Param("id") id: string,
    @Body() dto: UpdateStaticPageDto,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    // Get old data for comparison
    const oldStaticPage = await this.staticPageService.findOne(id, siteId);
    const result = await this.staticPageService.update(id, siteId, dto);

    // Log the action with detailed description
    const description = generateUpdateDescription(
      "static page",
      result.translations.map((t) => ({ lang: t.lang, name: t.title })),
      {
        translations: oldStaticPage.translations.map((t) => ({ lang: t.lang, name: t.title })),
        category: oldStaticPage.category,
        isActive: oldStaticPage.isActive,
      },
      {
        translations: result.translations.map((t) => ({ lang: t.lang, name: t.title })),
        category: result.category,
        isActive: result.isActive,
      }
    );
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "update",
        entityType: "staticPage",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Delete("/static-pages/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async deleteStaticPage(
    @Param("id") id: string,
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new Error("User has no associated site");
    }
    if (!user.siteIds.includes(siteId)) {
      throw new Error("User does not have access to this site");
    }
    // Get static page data before deletion for logging
    const staticPage = await this.staticPageService.findOne(id, siteId);
    const result = await this.staticPageService.remove(id, siteId);

    // Log the action with detailed description
    const description = generateDeleteDescription(
      "static page",
      staticPage.translations.map((t) => ({ lang: t.lang, name: t.title }))
    );
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "delete",
        entityType: "staticPage",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  // ==================== Users ====================

  @Get("/users")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getUsers(
    @Query("siteId") siteId?: string,
    @CurrentUser() user?: { id: string; role: UserRole; siteIds: string[] }
  ) {
    if (user?.role === UserRole.viewer) {
      const scope = await this.rbacService.getContentScope(user.id);
      if (scope.regionAdminSiteIds.length === 0) {
        throw new ForbiddenException("You cannot list users");
      }
    }
    const filterSiteId =
      user?.role === UserRole.superadmin || user?.role === UserRole.admin || user?.role === UserRole.viewer
        ? siteId
        : user?.siteIds[0];
    return this.usersService.findAll(filterSiteId);
  }

  @Get("/users/me")
  async getCurrentUser(@CurrentUser() user: { id: string }) {
    return this.usersService.getCurrentUser(user.id);
  }

  @Get("/users/:id")
  @Roles(UserRole.admin)
  async getUser(@Param("id") id: string) {
    return this.usersService.findOne(id);
  }

  @Put("/users/:id/role")
  @Roles(UserRole.superadmin)
  async updateUserRole(
    @Param("id") id: string,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() user: { role: UserRole }
  ) {
    return this.usersService.updateRole(id, dto.role, user.role);
  }

  @Post("/users")
  @Roles(UserRole.superadmin)
  async createUser(
    @Body() dto: CreateUserDto,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    const result = await this.usersService.create(dto, user.role);

    // Log to first site of the created user
    const siteId = dto.siteIds?.[0] || user.siteIds[0];
    if (siteId) {
      // Log the action with detailed description
      const description = generateCreateDescription("user", null, {
        username: result.username,
        email: result.email,
        firstName: result.firstName,
        lastName: result.lastName,
        role: result.role,
      });
      await this.eventLogService
        .create({
          siteId,
          userId: user.id,
          action: "create",
          entityType: "user",
          entityId: result.id,
          description,
        })
        .catch((err) => console.error("Failed to log:", err));
    }

    return result;
  }

  @Put("/users/:id/password")
  async setUserPassword(
    @Param("id") id: string,
    @Body() body: { password: string },
    @CurrentUser() user: { id: string; role: UserRole }
  ) {
    if (!body?.password || typeof body.password !== "string") {
      throw new BadRequestException("Password is required");
    }
    return this.usersService.setPassword(id, body.password, user.role);
  }

  @Put("/users/:id")
  async updateUser(
    @Param("id") id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    // Users can only update themselves, unless they are superadmin or admin
    if (user.id !== id && user.role !== UserRole.superadmin && user.role !== UserRole.admin) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_UPDATE_OWN_PROFILE_ONLY);
    }
    // Get old data for comparison
    const oldUser = await this.usersService.findOne(id);
    const result = await this.usersService.updateUserWithSites(id, dto, user.role, {
      isSelf: user.id === id,
    });

    const siteId = user.siteIds[0];
    if (siteId) {
      // Log the action with detailed description
      const description = generateUpdateDescription(
        "user",
        null,
        {
          username: oldUser.username,
          email: oldUser.email,
          firstName: oldUser.firstName,
          lastName: oldUser.lastName,
          role: oldUser.role,
          isActive: oldUser.isActive,
        },
        {
          username: result.username,
          email: result.email,
          firstName: result.firstName,
          lastName: result.lastName,
          role: result.role,
          isActive: result.isActive,
        }
      );
      await this.eventLogService
        .create({
          siteId,
          userId: user.id,
          action: "update",
          entityType: "user",
          entityId: id,
          description,
        })
        .catch((err) => console.error("Failed to log:", err));
    }

    return result;
  }

  @Delete("/users/:id")
  @Roles(UserRole.superadmin)
  async deleteUser(
    @Param("id") id: string,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    // Get user data before deletion for logging
    const userToDelete = await this.usersService.findOne(id);
    const result = await this.usersService.remove(id, user.role);

    const siteId = user.siteIds[0];
    if (siteId) {
      // Log the action with detailed description
      const description = generateDeleteDescription("user", null, {
        username: userToDelete.username,
        email: userToDelete.email,
        firstName: userToDelete.firstName,
        lastName: userToDelete.lastName,
      });
      await this.eventLogService
        .create({
          siteId,
          userId: user.id,
          action: "delete",
          entityType: "user",
          entityId: id,
          description,
        })
        .catch((err) => console.error("Failed to log:", err));
    }

    return result;
  }

  @Post("/users/:id/two-factor/disable")
  @Roles(UserRole.superadmin, UserRole.admin)
  async disableTwoFactorForUser(
    @Param("id") id: string,
    @Body() body: { password?: string },
    @CurrentUser() actor: { id: string; role: UserRole }
  ) {
    // Step-up: require the acting admin's password before stripping another user's 2FA.
    const password = typeof body?.password === "string" ? body.password : "";
    if (!password || password.length < 6) {
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST_2FA_STEP_UP_REQUIRED);
    }
    const hash = await this.twoFactorService.getPasswordHash(actor.id);
    const bcryptMod = await import("bcryptjs");
    const compare = bcryptMod.compare ?? bcryptMod.default?.compare;
    if (!hash || !compare || !(await compare(password, hash))) {
      throw new UnauthorizedException(ERROR_MESSAGES.UNAUTHORIZED_2FA_STEP_UP);
    }
    await this.twoFactorService.disableTwoFactor(id);
    return { message: "2FA has been disabled for this user." };
  }

  // ==================== Sites ====================

  @Get("/sites")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getSites(@CurrentUser() user: { id: string; role: UserRole }) {
    const sites = await this.siteService.findAll();
    if (user.role === UserRole.superadmin || user.role === UserRole.admin) return sites;
    const scope = await this.rbacService.getContentScope(user.id);
    if (scope.regionEditorSiteIds.length === 0) {
      throw new ForbiddenException("Regions are outside your access");
    }
    return sites.filter((site) => scope.regionEditorSiteIds.includes(site.id));
  }

  @Get("/sites/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getSite(@Param("id") id: string, @CurrentUser() user: { siteIds: string[] }) {
    // Superadmin and admin can access any site
    // Other users can only access their assigned sites
    if (user.siteIds && !user.siteIds.includes(id)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
    }
    return this.siteService.findOne(id);
  }

  @Post("/sites")
  @Roles(UserRole.superadmin)
  async createSite(
    @Body() dto: CreateSiteDto,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const result = await this.siteService.create(dto);

    // TypeScript null check - create() should never return null, but we check for safety
    if (!result) {
      throw new Error("Site creation failed: result is null");
    }

    // Log to the first available site (or the newly created one)
    const siteId = result.id;
    // Log the action with detailed description
    const description = generateCreateDescription("site", result.translations, {
      isActive: result.isActive,
      plan: result.plan,
    });
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "create",
        entityType: "site",
        entityId: result.id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Put("/sites/:id")
  @Roles(UserRole.superadmin)
  async updateSite(
    @Param("id") id: string,
    @Body() dto: UpdateSiteDto,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    if (user.role !== UserRole.superadmin) {
      throw new ForbiddenException("Only a superadmin can edit a region");
    }
    // Get old data for comparison
    const oldSite = await this.siteService.findOne(id);
    const result = await this.siteService.update(id, dto);

    // Log the action with detailed description
    const description = generateUpdateDescription(
      "site",
      result.translations,
      {
        translations: oldSite.translations,
        isActive: oldSite.isActive,
        plan: oldSite.plan,
      },
      {
        translations: result.translations,
        isActive: result.isActive,
        plan: result.plan,
      }
    );
    await this.eventLogService
      .create({
        siteId: id,
        userId: user.id,
        action: "update",
        entityType: "site",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Delete("/sites/:id")
  @Roles(UserRole.superadmin)
  async deleteSite(
    @Param("id") id: string,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    // Get site data before deletion for logging
    const siteToDelete = await this.siteService.findOne(id);
    const result = await this.siteService.remove(id);

    // Log to first available site since we're deleting one
    const siteId = user.siteIds[0];
    if (siteId) {
      // Log the action with detailed description
      const description = generateDeleteDescription("site", siteToDelete.translations);
      await this.eventLogService
        .create({
          siteId,
          userId: user.id,
          action: "delete",
          entityType: "site",
          entityId: id,
          description,
        })
        .catch((err) => console.error("Failed to log:", err));
    }

    return result;
  }

  // ==================== Events ====================

  @Get("/events")
  async getEvents(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Query("siteId") siteIdParam?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("placeId") placeIdParam?: string,
    @Query("townId") townIdParam?: string
  ) {
    const scope = await this.rbacService.getContentScope(user.id);
    if (!this.rbacService.canListPlaces(scope)) {
      throw new ForbiddenException("Events are outside your access");
    }
    const siteId = siteIdParam || (scope.unrestricted ? user.siteIds[0] : null);
    if (scope.unrestricted) {
      if (!siteId) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_USER_NO_SITE);
      }
      if (!user.siteIds.includes(siteId)) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
      }
    }
    const pageNum = page ? parseInt(page, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.eventService.findAll(
      siteId,
      pageNum,
      limitNum,
      placeIdParam || undefined,
      townIdParam || undefined,
      this.rbacService.eventWhere(scope)
    );
  }

  @Get("/events/:id")
  async getEvent(@Param("id") id: string, @CurrentUser() user: { id: string; siteIds: string[] }) {
    const event = await this.rbacService.requireEvent(user.id, id);
    return this.eventService.findOne(id, event.siteId);
  }

  @Post("/events")
  async createEvent(
    @Body() dto: CreateEventDto,
    @CurrentUser() user: { id: string; siteIds: string[]; role: UserRole }
  ) {
    if (!dto.siteId && dto.placeId) {
      const place = await this.prisma.place.findUnique({
        where: { id: dto.placeId },
        select: { siteId: true },
      });
      if (place?.siteId) dto.siteId = place.siteId;
    }
    if (!dto.siteId) {
      dto.siteId = user.siteIds[0];
    }
    if (!dto.siteId) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_USER_NO_SITE);
    }

    // Region editor, town member, or place member. Superadmin passes inside the check.
    await this.rbacService.assertCanCreateEventForPlace(user.id, dto.siteId, dto.placeId || null);

    // Set createdByUserId for audit trail
    dto.createdByUserId = user.id;
    const result = await this.eventService.create(dto);

    // Log the action with detailed description
    const description = generateCreateDescription(
      "event",
      result.translations.map((t) => ({ lang: t.lang, name: t.title })),
      { isActive: result.isActive }
    );
    await this.eventLogService
      .create({
        siteId: dto.siteId,
        userId: user.id,
        action: "create",
        entityType: "event",
        entityId: result.id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Put("/events/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async updateEvent(
    @Param("id") id: string,
    @Body() dto: UpdateEventDto,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const visible = await this.rbacService.requireEvent(user.id, id);
    await this.rbacService.assertPlaceContentEditor(user.id, visible.placeId);
    const siteId = visible.siteId;
    // Get old data for comparison
    const oldEvent = await this.eventService.findOne(id, siteId);
    const result = await this.eventService.update(id, siteId, dto, user.id);

    // Log the action with detailed description
    const description = generateUpdateDescription(
      "event",
      result.translations.map((t) => ({ lang: t.lang, name: t.title })),
      {
        translations: oldEvent.translations.map((t) => ({ lang: t.lang, name: t.title })),
        isActive: oldEvent.isActive,
        placeId: oldEvent.placeId,
        startDate: oldEvent.startDate,
        endDate: oldEvent.endDate,
      },
      {
        translations: result.translations.map((t) => ({ lang: t.lang, name: t.title })),
        isActive: result.isActive,
        placeId: result.placeId,
        startDate: result.startDate,
        endDate: result.endDate,
      }
    );
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "update",
        entityType: "event",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  @Delete("/events/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async deleteEvent(
    @Param("id") id: string,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const visible = await this.rbacService.requireEvent(user.id, id);
    await this.rbacService.assertPlaceContentEditor(user.id, visible.placeId);
    const siteId = visible.siteId;
    // Get event data before deletion for logging
    const event = await this.eventService.findOne(id, siteId);
    const result = await this.eventService.remove(id, siteId, user.id);

    // Log the action with detailed description
    const description = generateDeleteDescription(
      "event",
      event.translations.map((t) => ({ lang: t.lang, name: t.title }))
    );
    await this.eventLogService
      .create({
        siteId,
        userId: user.id,
        action: "delete",
        entityType: "event",
        entityId: id,
        description,
      })
      .catch((err) => console.error("Failed to log:", err));

    return result;
  }

  // ==================== App Settings ====================

  // Specific routes must come before parameterized routes
  @Get("/app-settings/platform-facebook")
  @Roles(UserRole.superadmin)
  getPlatformFacebook() {
    return this.appSettingsService.getPlatformFacebook();
  }

  @Put("/app-settings/platform-facebook")
  @Roles(UserRole.superadmin)
  setPlatformFacebook(
    @Body() body: { appId?: string | null; appSecret?: string | null; clearSecret?: boolean; metaPixelId?: string | null }
  ) {
    return this.appSettingsService.setPlatformFacebook(body || {});
  }

  @Get("/app-settings/collection-footer")
  @Roles(UserRole.superadmin)
  async getCollectionFooterFallback() {
    return this.appSettingsService.getCollectionFooterFallback();
  }

  @Put("/app-settings/collection-footer")
  @Roles(UserRole.superadmin)
  async setCollectionFooterFallback(@Body() dto: { hu?: string; en?: string; de?: string }) {
    await this.appSettingsService.setCollectionFooterFallback(dto || {});
    return this.appSettingsService.getCollectionFooterFallback();
  }

  @Get("/app-settings/default-language")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getDefaultLanguage() {
    const lang = await this.appSettingsService.getDefaultLanguage();
    return { defaultLanguage: lang };
  }

  @Put("/app-settings/default-language")
  @Roles(UserRole.superadmin, UserRole.admin)
  async setDefaultLanguage(@Body() dto: { language: string }) {
    return this.appSettingsService.setDefaultLanguage(requireUiLang(dto.language));
  }

  /** Master crawl switch (AppSetting globalCrawlability). Off → noindex for region/content pages; platform landing uses its own switch. */
  @Get("/app-settings/global-crawlability")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getGlobalCrawlability() {
    const isCrawlable = await this.appSettingsService.getGlobalCrawlability();
    return { isCrawlable };
  }

  /** Update master crawl switch. Roles: superadmin/admin. Side effect: sitemap invalidate. */
  @Put("/app-settings/global-crawlability")
  @Roles(UserRole.superadmin, UserRole.admin)
  async setGlobalCrawlability(@Body() dto: { isCrawlable: boolean }) {
    return this.appSettingsService.setGlobalCrawlability(dto.isCrawlable);
  }

  /** Platform overview only (platform.landingCrawlable). Default off; independent of global crawl. */
  @Get("/app-settings/landing-crawlability")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getLandingCrawlability() {
    const isCrawlable = await this.appSettingsService.getLandingCrawlability();
    return { isCrawlable };
  }

  /** Update platform-landing crawl flag. Roles: superadmin/admin. Side effect: sitemap invalidate. */
  @Put("/app-settings/landing-crawlability")
  @Roles(UserRole.superadmin, UserRole.admin)
  async setLandingCrawlability(@Body() dto: { isCrawlable: boolean }) {
    await this.appSettingsService.setLandingCrawlability(dto.isCrawlable);
    const isCrawlable = await this.appSettingsService.getLandingCrawlability();
    return { isCrawlable };
  }

  /** Free-plan trial length (days) before auto-suspend. */
  @Get("/app-settings/free-trial-days")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getFreeTrialDays() {
    const days = await this.appSettingsService.getFreeTrialDays();
    return { days };
  }

  @Put("/app-settings/free-trial-days")
  @Roles(UserRole.superadmin, UserRole.admin)
  async setFreeTrialDays(@Body() dto: { days: number }) {
    await this.appSettingsService.setFreeTrialDays(Number(dto.days));
    const days = await this.appSettingsService.getFreeTrialDays();
    return { days };
  }

  /** Extensible currency catalog for landing plan cards. */
  @Get("/app-settings/currencies")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async listCurrencies() {
    return this.appSettingsService.listCurrencies();
  }

  @Put("/app-settings/currencies")
  @Roles(UserRole.superadmin, UserRole.admin)
  async upsertCurrency(
    @Body() dto: { code?: string; name?: string; plural?: string; symbol?: string | null }
  ) {
    return this.appSettingsService.upsertCurrency({
      code: dto.code ?? "",
      name: dto.name,
      plural: dto.plural,
      symbol: dto.symbol,
    });
  }

  @Delete("/app-settings/currencies/:code")
  @Roles(UserRole.superadmin, UserRole.admin)
  async deleteCurrency(@Param("code") code: string) {
    return this.appSettingsService.deleteCurrency(code);
  }

  /** Per UI-language currency for platform landing cards. */
  @Get("/app-settings/currency-by-lang")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getCurrencyByLang() {
    const byLang = await this.appSettingsService.getCurrencyByLang();
    return { byLang };
  }

  @Put("/app-settings/currency-by-lang")
  @Roles(UserRole.superadmin, UserRole.admin)
  async setCurrencyByLang(@Body() dto: { byLang?: Record<string, string> }) {
    const byLang = await this.appSettingsService.setCurrencyByLang(dto.byLang ?? {});
    return { byLang };
  }

  @Get("/app-settings")
  @Roles(UserRole.superadmin, UserRole.admin)
  async getAppSettings() {
    return this.appSettingsService.findAll();
  }

  @Get("/app-settings/:key")
  @Roles(UserRole.superadmin, UserRole.admin)
  async getAppSetting(@Param("key") key: string) {
    return this.appSettingsService.findOne(key);
  }

  @Post("/app-settings")
  @Roles(UserRole.superadmin, UserRole.admin)
  async createAppSetting(@Body() dto: AppSettingDto, @CurrentUser() user: { role: UserRole }) {
    if (!canEditCopy({ role: user.role }, "platform")) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_PLATFORM_SETTINGS_SUPERADMIN_ONLY);
    }
    return this.appSettingsService.upsert(dto.key, dto);
  }

  @Put("/app-settings/:key")
  @Roles(UserRole.superadmin, UserRole.admin)
  async updateAppSetting(
    @Param("key") key: string,
    @Body() dto: Omit<AppSettingDto, "key">,
    @CurrentUser() user: { role: UserRole }
  ) {
    if (!canEditCopy({ role: user.role }, "platform")) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_PLATFORM_SETTINGS_SUPERADMIN_ONLY);
    }
    return this.appSettingsService.upsert(key, dto);
  }

  @Delete("/app-settings/:key")
  @Roles(UserRole.superadmin)
  async deleteAppSetting(@Param("key") key: string) {
    return this.appSettingsService.delete(key);
  }

  // ==================== Event Logs ====================

  @Get("/event-logs")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getEventLogs(
    @Query() filters: EventLogFilterDto,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    // Convert string query params to numbers
    const normalizedFilters: EventLogFilterDto = {
      ...filters,
      page: filters.page
        ? typeof filters.page === "string"
          ? parseInt(filters.page, 10)
          : filters.page
        : undefined,
      limit: filters.limit
        ? typeof filters.limit === "string"
          ? parseInt(filters.limit, 10)
          : filters.limit
        : undefined,
    };
    if (normalizedFilters.scope === "global") {
      if (user.role !== UserRole.superadmin) {
        throw new ForbiddenException("Only a superadmin can read the full event log");
      }
      return this.eventLogService.findWhere({}, normalizedFilters);
    }
    const accessWhere = await this.eventLogAccessWhere(user.id);
    return this.eventLogService.findWhere(accessWhere, normalizedFilters);
  }

  /** Region editors see their regions. Town and place users see only those entities and their events. */
  private async eventLogAccessWhere(userId: string) {
    const scope = await this.rbacService.getContentScope(userId);
    if (scope.unrestricted) return {};
    const or: Array<Record<string, unknown>> = [];
    if (scope.regionEditorSiteIds.length) {
      or.push({ siteId: { in: scope.regionEditorSiteIds } });
    }
    const placeIds = [...scope.placeIds];
    if (scope.townIds.length) {
      const rows = await this.prisma.place.findMany({
        where: { townId: { in: scope.townIds } },
        select: { id: true },
      });
      for (const row of rows) {
        if (!placeIds.includes(row.id)) placeIds.push(row.id);
      }
      or.push({ entityType: "town", entityId: { in: scope.townIds } });
    }
    if (placeIds.length) {
      const events = await this.prisma.event.findMany({
        where: { placeId: { in: placeIds } },
        select: { id: true },
      });
      or.push({ entityType: "place", entityId: { in: placeIds } });
      const eventIds = events.map((row) => row.id);
      if (eventIds.length) or.push({ entityType: "event", entityId: { in: eventIds } });
    }
    if (!or.length) return { id: { in: [] as string[] } };
    return { OR: or };
  }

  @Get("/event-logs/filter-options")
  @Roles(UserRole.superadmin, UserRole.admin)
  async getEventLogFilterOptions(
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    return this.eventLogService.getFilterOptions(user.role, user.siteIds);
  }

  @Get("/event-logs/export")
  @Roles(UserRole.superadmin, UserRole.admin)
  async exportEventLogs(
    @Query() filters: EventLogFilterDto,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] },
    @Res() res: Response
  ) {
    // Convert string query params to numbers
    const normalizedFilters: EventLogFilterDto = {
      ...filters,
      page: filters.page
        ? typeof filters.page === "string"
          ? parseInt(filters.page, 10)
          : filters.page
        : undefined,
      limit: filters.limit
        ? typeof filters.limit === "string"
          ? parseInt(filters.limit, 10)
          : filters.limit
        : undefined,
    };
    const csv = await this.eventLogService.exportToCsv(user.role, user.siteIds, normalizedFilters);

    const filename = `event-logs-${new Date().toISOString().split("T")[0]}.csv`;
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Delete("/event-logs")
  @Roles(UserRole.superadmin)
  async deleteEventLogs(
    @Query() filters: EventLogFilterDto,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    // Convert string query params to numbers
    const normalizedFilters: EventLogFilterDto = {
      ...filters,
      page: filters.page
        ? typeof filters.page === "string"
          ? parseInt(filters.page, 10)
          : filters.page
        : undefined,
      limit: filters.limit
        ? typeof filters.limit === "string"
          ? parseInt(filters.limit, 10)
          : filters.limit
        : undefined,
    };
    return this.eventLogService.delete(user.role, user.siteIds, normalizedFilters);
  }

  @Post("/maintenance/generate-missing-slugs")
  @Roles(UserRole.superadmin)
  async generateMissingSlugs(
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { siteIds: string[] }
  ) {
    const siteId = siteIdParam || user.siteIds[0];
    if (!siteId) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_USER_NO_SITE);
    }
    if (!user.siteIds.includes(siteId)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
    }

    const result = await this.placeService.generateMissingSlugs(siteId);
    return result;
  }

  // ==================== Brands ====================

  @Get("/brands")
  @Roles(UserRole.superadmin, UserRole.admin)
  async getBrands() {
    try {
      return await this.brandService.findAll();
    } catch (error) {
      throw error;
    }
  }

  @Get("/brands/:id")
  @Roles(UserRole.superadmin, UserRole.admin)
  async getBrand(@Param("id") id: string) {
    try {
      return await this.brandService.findOne(id);
    } catch (error) {
      throw error;
    }
  }

  @Post("/brands")
  @Roles(UserRole.superadmin, UserRole.admin)
  async createBrand(@Body() dto: CreateBrandDto) {
    try {
      return await this.brandService.create(dto);
    } catch (error) {
      throw error;
    }
  }

  @Put("/brands/:id")
  @Roles(UserRole.superadmin, UserRole.admin)
  async updateBrand(@Param("id") id: string, @Body() dto: UpdateBrandDto) {
    try {
      return await this.brandService.update(id, dto);
    } catch (error) {
      throw error;
    }
  }

  @Delete("/brands/:id")
  @Roles(UserRole.superadmin, UserRole.admin)
  async deleteBrand(@Param("id") id: string) {
    try {
      return await this.brandService.delete(id);
    } catch (error) {
      throw error;
    }
  }

  // ==================== Site Instances ====================

  @Get("/site-instances")
  @Roles(UserRole.superadmin, UserRole.admin)
  async getSiteInstances(
    @Query("siteId") siteId?: string,
    @CurrentUser() user?: { siteIds: string[] }
  ) {
    // If siteId not provided and user has siteIds, use first site
    const resolvedSiteId = siteId || user?.siteIds?.[0];
    return this.siteInstanceService.findAll(resolvedSiteId);
  }

  @Get("/site-instances/:id")
  @Roles(UserRole.superadmin, UserRole.admin)
  async getSiteInstance(@Param("id") id: string) {
    return this.siteInstanceService.findOne(id);
  }

  @Post("/site-instances")
  @Roles(UserRole.superadmin, UserRole.admin)
  async createSiteInstance(@Body() dto: CreateSiteInstanceDto) {
    return this.siteInstanceService.create(dto);
  }

  @Put("/site-instances/:id")
  @Roles(UserRole.superadmin, UserRole.admin)
  async updateSiteInstance(@Param("id") id: string, @Body() dto: UpdateSiteInstanceDto) {
    return this.siteInstanceService.update(id, dto);
  }

  @Delete("/site-instances/:id")
  @Roles(UserRole.superadmin, UserRole.admin)
  async deleteSiteInstance(@Param("id") id: string) {
    return this.siteInstanceService.delete(id);
  }

  // ==================== Access grants (region / town / place) ====================

  @Get("/access/scope")
  async getAccessScope(@CurrentUser() user: { id: string }) {
    return this.accessService.scope(user.id);
  }

  @Get("/access/grants")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getAccessGrants(@CurrentUser() user: { id: string }) {
    return this.accessService.listGrants(user.id);
  }

  @Post("/access/grants")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async createAccessGrant(
    @Body() dto: CreateAccessGrantDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.accessService.createGrant(user.id, dto);
  }

  @Delete("/access/grants/:kind/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async deleteAccessGrant(
    @Param("kind") kind: "region" | "town" | "place",
    @Param("id") id: string,
    @CurrentUser() user: { id: string }
  ) {
    return this.accessService.deleteGrant(user.id, kind, id);
  }

  @Get("/towns/:townId/members")
  @Roles(UserRole.superadmin)
  async getTownMembers(
    @Param("townId") townId: string,
    @CurrentUser() user: { id: string }
  ) {
    return this.accessService.listTownMembers(user.id, townId);
  }

  // ==================== Site Memberships ====================
  // Assigning a region role is superadmin-only. Others may only read their own row.

  @Get("/site-memberships")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getSiteMemberships(
    @Query("siteId") siteId?: string,
    @Query("userId") userIdQuery?: string,
    @CurrentUser() user?: { id: string; role: UserRole }
  ) {
    const scope = user ? await this.rbacService.getContentScope(user.id) : null;
    const rows = await this.siteMembershipService.findAll(siteId, userIdQuery);
    if (!user || !scope || scope.unrestricted) {
      return rows;
    }
    if (scope.regionAdminSiteIds.length) {
      return rows.filter((row) => scope.regionAdminSiteIds.includes(row.siteId));
    }
    return rows.filter((row) => row.userId === user.id);
  }

  @Get("/site-memberships/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getSiteMembership(@Param("id") id: string, @CurrentUser() user: { id: string }) {
    const row = await this.siteMembershipService.findOne(id);
    const scope = await this.rbacService.getContentScope(user.id);
    if (scope.unrestricted || scope.regionAdminSiteIds.includes(row.siteId) || row.userId === user.id) {
      return row;
    }
    throw new ForbiddenException("Membership is outside your access");
  }

  @Post("/site-memberships")
  @Roles(UserRole.superadmin)
  async createSiteMembership(
    @Body() dto: CreateSiteMembershipDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.siteMembershipService.create(dto, user.id);
  }

  @Put("/site-memberships/:id")
  @Roles(UserRole.superadmin)
  async updateSiteMembership(
    @Param("id") id: string,
    @Body() dto: UpdateSiteMembershipDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.siteMembershipService.update(id, dto, user.id);
  }

  @Delete("/site-memberships/:id")
  @Roles(UserRole.superadmin)
  async deleteSiteMembership(@Param("id") id: string, @CurrentUser() user: { id: string }) {
    return this.siteMembershipService.delete(id, user.id);
  }

  // ==================== Place Memberships ====================
  // Editor allowed so régióadmin (siteadmin SiteRole) can manage; service enforces RBAC.

  @Get("/place-memberships")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getPlaceMemberships(
    @Query("placeId") placeId?: string,
    @Query("userId") userId?: string,
    @CurrentUser() user?: { id: string; role: UserRole }
  ) {
    const rows = await this.placeMembershipService.findAll(placeId, userId);
    if (!user) throw new ForbiddenException("Membership is outside your access");
    const scope = await this.rbacService.getContentScope(user.id);
    if (scope.unrestricted) return rows;
    const where =
      user.role === UserRole.admin
        ? this.rbacService.adminMembershipPlaceWhere(scope)
        : this.rbacService.placeWhere(scope);
    if (!where) return rows;
    const visible = await this.prisma.place.findMany({
      where,
      select: { id: true },
    });
    const allowed = new Set(visible.map((place) => place.id));
    return rows.filter((row) => allowed.has(row.placeId));
  }

  @Get("/place-memberships/my-places")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getMyPlaces(
    @Query("siteId") siteId?: string,
    @CurrentUser() user?: { id: string; siteIds: string[] }
  ) {
    if (!user?.id) {
      throw new ForbiddenException(ERROR_MESSAGES.BAD_REQUEST_USER_ID_REQUIRED);
    }
    return this.placeMembershipService.getMyPlaces(user.id, siteId);
  }

  @Get("/place-memberships/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async getPlaceMembership(@Param("id") id: string, @CurrentUser() user: { id: string; role: UserRole }) {
    const row = await this.placeMembershipService.findOne(id);
    const scope = await this.rbacService.getContentScope(user.id);
    if (scope.unrestricted) return row;
    const where =
      user.role === UserRole.admin
        ? this.rbacService.adminMembershipPlaceWhere(scope)
        : this.rbacService.placeWhere(scope);
    const visible = where
      ? await this.prisma.place.findFirst({ where: { AND: [{ id: row.placeId }, where] }, select: { id: true } })
      : { id: row.placeId };
    if (!visible) throw new ForbiddenException("Membership is outside your access");
    return row;
  }

  @Post("/places/:id/members")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async invitePlaceMember(
    @Param("id") id: string,
    @Body() body: { email?: string; role?: PlaceRole },
    @CurrentUser() user: { id: string }
  ) {
    if (!body.email || !body.role) {
      throw new BadRequestException("Email and place role are required");
    }
    return this.placeMembershipService.inviteByEmail(user.id, id, body.email, body.role);
  }

  @Post("/place-memberships")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async createPlaceMembership(
    @Body() dto: CreatePlaceMembershipDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.placeMembershipService.create(dto, user.id);
  }

  @Put("/place-memberships/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async updatePlaceMembership(
    @Param("id") id: string,
    @Body() dto: UpdatePlaceMembershipDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.placeMembershipService.update(id, dto, user.id);
  }

  @Delete("/place-memberships/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async deletePlaceMembership(@Param("id") id: string, @CurrentUser() user: { id: string }) {
    return this.placeMembershipService.delete(id, user.id);
  }

  // ==================== Visitor ladder ====================

  @Get("/visitor-ladder")
  @Roles(UserRole.superadmin)
  getVisitorLadder() {
    return this.visitorLadderService.getConfig();
  }

  @Put("/visitor-ladder")
  @Roles(UserRole.superadmin)
  saveVisitorLadder(@Body() body: unknown) {
    return this.visitorLadderService.saveConfig(body);
  }

  // ==================== Subscriptions ====================

  @Get("/subscriptions")
  @Roles(UserRole.superadmin)
  async getSubscriptions(
    @Query("scope") scope?: "site" | "place" | "all",
    @Query("status") status?: string,
    @Query("plan") plan?: string,
    @Query("q") q?: string,
    @Query("expiresWithinDays") expiresWithinDays?: string,
    @Query("take") take?: string,
    @Query("skip") skip?: string
  ) {
    return this.subscriptionService.findAll({
      scope: scope as "site" | "place" | "all" | undefined,
      status: status as any,
      plan: plan as any,
      q,
      expiresWithinDays: expiresWithinDays ? parseInt(expiresWithinDays, 10) : undefined,
      take: take ? parseInt(take, 10) : undefined,
      skip: skip ? parseInt(skip, 10) : undefined,
    });
  }

  @Get("/subscriptions/expiring")
  @Roles(UserRole.superadmin)
  async getExpiringSubscriptions(
    @Query("scope") scope?: "site" | "place" | "all",
    @Query("withinDays") withinDays?: string
  ) {
    return this.subscriptionService.getExpiring({
      scope: scope as "site" | "place" | "all" | undefined,
      withinDays: withinDays ? parseInt(withinDays, 10) : undefined,
    });
  }

  @Get("/subscriptions/summary")
  @Roles(UserRole.superadmin)
  async getSubscriptionSummary(
    @Query("scope") scope?: "site" | "place" | "all",
    @Query("rangeDays") rangeDays?: string
  ) {
    return this.subscriptionService.getSummary({
      scope: scope as "site" | "place" | "all" | undefined,
      rangeDays: rangeDays ? parseInt(rangeDays, 10) : undefined,
    });
  }

  @Get("/subscriptions/trends")
  @Roles(UserRole.superadmin)
  async getSubscriptionTrends(
    @Query("scope") scope?: "site" | "place" | "all",
    @Query("weeks") weeks?: string
  ) {
    return this.subscriptionService.getTrends({
      scope: scope as "site" | "place" | "all" | undefined,
      weeks: weeks ? parseInt(weeks, 10) : undefined,
    });
  }

  @Put("/subscriptions/:scope/:id")
  @Roles(UserRole.superadmin)
  async updateSubscription(
    @Param("scope") scope: "site" | "place",
    @Param("id") id: string,
    @Body() dto: UpdateSubscriptionDto,
    @CurrentUser() user: { id: string }
  ) {
    return this.subscriptionService.update(scope, id, dto, user.id);
  }

  @Post("/subscriptions/:scope/:id/extend")
  @Roles(UserRole.superadmin)
  async extendSubscription(
    @Param("scope") scope: "site" | "place",
    @Param("id") id: string,
    @CurrentUser() user: { id: string }
  ) {
    return this.subscriptionService.extend(scope, id, user.id);
  }

  @Get("/subscriptions/:scope/:id/history")
  @Roles(UserRole.superadmin)
  async getSubscriptionHistory(
    @Param("scope") scope: "site" | "place",
    @Param("id") id: string,
    @Query("skip") skip?: string,
    @Query("take") take?: string
  ) {
    const skipNum = skip ? parseInt(skip, 10) : undefined;
    const takeNum = take ? parseInt(take, 10) : undefined;
    return this.subscriptionService.getHistory(scope, id, skipNum, takeNum);
  }

  // ==================== Galleries ====================

  @Get("/galleries")
  async getGalleries(
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] },
    @Query("siteId") siteIdParam?: string,
    @Query("placeId") placeId?: string,
    @Query("eventId") eventId?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ) {
    const scope = await this.rbacService.getContentScope(user.id);
    if (!this.rbacService.canListPlaces(scope)) {
      throw new ForbiddenException("Galleries are outside your access");
    }
    const siteId =
      scope.unrestricted
        ? siteIdParam || user.siteIds[0]
        : siteIdParam
          ? await this.rbacService.defaultContentSiteId(user.id, siteIdParam, user.siteIds)
          : undefined;
    if (scope.unrestricted) {
      if (!siteId || !user.siteIds.includes(siteId)) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
      }
    }
    const pageNum = page ? parseInt(page, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.galleryService.findAll(user.id, siteId, placeId, eventId, pageNum, limitNum);
  }

  @Get("/galleries/:id")
  async getGallery(
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] },
    @Param("id") id: string,
    @Query("siteId") siteIdParam?: string
  ) {
    const scope = await this.rbacService.getContentScope(user.id);
    if (!this.rbacService.canListPlaces(scope)) {
      throw new ForbiddenException("Galleries are outside your access");
    }
    if (scope.unrestricted) {
      const siteId = siteIdParam || user.siteIds[0];
      if (!siteId || !user.siteIds.includes(siteId)) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
      }
      return this.galleryService.findOne(user.id, id, siteId);
    }
    if (siteIdParam) await this.rbacService.assertReadableSite(user.id, siteIdParam);
    return this.galleryService.findOne(user.id, id, siteIdParam);
  }

  @Post("/galleries")
  async createGallery(@CurrentUser() user: { id: string }, @Body() dto: CreateGalleryDto) {
    if (dto.siteId) await this.rbacService.assertReadableSite(user.id, dto.siteId);
    return this.galleryService.create(user.id, dto);
  }

  @Put("/galleries/:id")
  async updateGallery(
    @CurrentUser() user: { id: string },
    @Param("id") id: string,
    @Body() dto: UpdateGalleryDto,
    @Query("siteId") siteIdParam?: string
  ) {
    if (siteIdParam) await this.rbacService.assertReadableSite(user.id, siteIdParam);
    return this.galleryService.update(id, user.id, siteIdParam, dto);
  }

  @Delete("/galleries/:id")
  async deleteGallery(
    @CurrentUser() user: { id: string },
    @Param("id") id: string,
    @Query("siteId") siteIdParam?: string
  ) {
    if (siteIdParam) await this.rbacService.assertReadableSite(user.id, siteIdParam);
    return this.galleryService.delete(user.id, id, siteIdParam);
  }

  // ==================== Site Status & Statistics ====================
  // Content-scoped: superadmin sees all regions; admin/régióadmin (editor + siteadmin) only assigned sites.
  // Cache invalidation stays superadmin-only below.

  @Get("/site-status")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor, UserRole.viewer)
  async getSiteStatus(
    @Query("siteId") siteIdParam: string | undefined,
    @CurrentUser() user: { id: string; role: UserRole; siteIds: string[] }
  ) {
    const isSuperadmin = user.role === UserRole.superadmin;
    const scope = await this.rbacService.getContentScope(user.id);
    if (siteIdParam && !isSuperadmin && !scope.regionAdminSiteIds.includes(siteIdParam)) {
      throw new ForbiddenException("Region status is outside your access");
    }
    const siteIds = siteIdParam
      ? [siteIdParam]
      : isSuperadmin
        ? (user.siteIds ?? [])
        : scope.regionAdminSiteIds;
    if (!isSuperadmin && scope.regionAdminSiteIds.length === 0) {
      throw new ForbiddenException("Region status is outside your access");
    }

    if (!isSuperadmin && siteIds.length === 0) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_USER_NO_REGION);
    }

    const siteFilter = siteIdParam || !isSuperadmin ? { id: { in: siteIds } } : undefined;
    const scoped = siteIdParam || !isSuperadmin ? { siteId: { in: siteIds } } : {};
    const userScoped = isSuperadmin && !siteIdParam
      ? {}
      : {
          OR: [
            { sites: { some: { siteId: { in: siteIds } } } },
            { siteMemberships: { some: { siteId: { in: siteIds } } } },
          ],
        };

    const [
      totalSites,
      activeSites,
      totalPlaces,
      activePlaces,
      totalEvents,
      activeEvents,
      upcomingEvents,
      totalUsers,
      activeUsers,
      totalCategories,
      totalTags,
      totalTowns,
      totalGalleries,
      totalSubscriptions,
      activeSubscriptions,
    ] = await Promise.all([
      this.prisma.site.count({ where: siteFilter }),
      this.prisma.site.count({ where: { ...siteFilter, isActive: true } }),
      this.prisma.place.count({ where: scoped }),
      this.prisma.place.count({ where: { ...scoped, isActive: true } }),
      this.prisma.event.count({ where: scoped }),
      this.prisma.event.count({ where: { ...scoped, isActive: true } }),
      this.prisma.event.count({
        where: {
          ...scoped,
          isActive: true,
          startDate: { gte: new Date() },
        },
      }),
      this.prisma.user.count({ where: userScoped }),
      this.prisma.user.count({ where: { ...userScoped, isActive: true } }),
      this.prisma.category.count({ where: scoped }),
      this.prisma.tag.count({ where: scoped }),
      this.prisma.town.count({ where: scoped }),
      this.prisma.gallery.count({ where: { ...scoped, isActive: true } }),
      this.prisma.siteSubscription.count({ where: scoped }),
      this.prisma.siteSubscription.count({
        where: { ...scoped, status: "ACTIVE" },
      }),
    ]);

    // Get recent activity (last 7 days)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const [recentPlaces, recentEvents, recentUsers, recentEventLogs] = await Promise.all([
      this.prisma.place.count({
        where: { ...scoped, createdAt: { gte: sevenDaysAgo } },
      }),
      this.prisma.event.count({
        where: { ...scoped, createdAt: { gte: sevenDaysAgo } },
      }),
      this.prisma.user.count({
        where: { ...userScoped, createdAt: { gte: sevenDaysAgo } },
      }),
      this.prisma.eventLog.count({
        where: { ...scoped, createdAt: { gte: sevenDaysAgo } },
      }),
    ]);

    // Get sites by plan (scoped for non-superadmin)
    const sitesByPlan = await this.prisma.site.groupBy({
      by: ["plan"],
      where: siteFilter,
      _count: true,
    });

    return {
      overview: {
        sites: {
          total: totalSites,
          active: activeSites,
          inactive: totalSites - activeSites,
        },
        places: {
          total: totalPlaces,
          active: activePlaces,
          inactive: totalPlaces - activePlaces,
        },
        events: {
          total: totalEvents,
          active: activeEvents,
          upcoming: upcomingEvents,
          inactive: totalEvents - activeEvents,
        },
        users: {
          total: totalUsers,
          active: activeUsers,
          inactive: totalUsers - activeUsers,
        },
        content: {
          categories: totalCategories,
          tags: totalTags,
          towns: totalTowns,
          galleries: totalGalleries,
        },
        subscriptions: {
          total: totalSubscriptions,
          active: activeSubscriptions,
          inactive: totalSubscriptions - activeSubscriptions,
        },
      },
      recentActivity: {
        places: recentPlaces,
        events: recentEvents,
        users: recentUsers,
        eventLogs: recentEventLogs,
        period: "7 days",
      },
      sitesByPlan: sitesByPlan.map((item) => ({
        plan: item.plan,
        count: item._count,
      })),
    };
  }

  // ==================== Facebook / social OG scrape ====================

  /**
   * Whether the platform Facebook App ID and App Secret are set.
   * Unauthenticated scrape is not allowed by Meta; a missing pair → UI no-ops with a clear toast.
   */
  @Get("/seo/facebook-scrape/status")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  facebookScrapeStatus() {
    return this.facebookOgScrapeService.status();
  }

  /**
   * Best-effort Facebook OG cache refresh (Sharing Debugger "Scrape Again" equivalent).
   * Body: `{ urls?: string[], url?: string, siteId?: string }`.
   * Does not invent success when credentials are missing (`configured: false`).
   */
  @Post("/seo/facebook-scrape")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async facebookScrape(
    @Body() body: { urls?: string[]; url?: string; siteId?: string },
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const urls = [
      ...(Array.isArray(body?.urls) ? body.urls : []),
      ...(body?.url ? [body.url] : []),
    ]
      .map((u) => String(u || "").trim())
      .filter(Boolean);

    let result;
    if (body?.siteId) {
      if (!urls.length) {
        result = await this.facebookOgScrapeService.scrapeSite(body.siteId);
      } else {
        result = await this.facebookOgScrapeService.scrapeUrls(urls);
      }
    } else if (urls.length) {
      result = await this.facebookOgScrapeService.scrapeUrls(urls);
    } else {
      throw new BadRequestException("Provide url, urls, or siteId");
    }

    if (user.siteIds?.length) {
      await this.eventLogService
        .create({
          siteId: body?.siteId || user.siteIds[0],
          userId: user.id,
          action: "facebook_og_scrape",
          entityType: "system",
          entityId: body?.siteId || result.results[0]?.url || "urls",
          description: result.configured
            ? `Facebook OG scrape: ok=${result.ok} (${result.results.length} URL(s))`
            : "Facebook OG scrape skipped (platform App ID/Secret unset)",
        })
        .catch((err) => console.error("Failed to log facebook scrape:", err));
    }

    return result;
  }

  // ==================== Cache Management ====================

  @Post("/cache/invalidate")
  @Roles(UserRole.superadmin)
  async invalidateCache(
    @Body() body: { cacheType: string },
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    const { cacheType } = body;

    // Log the cache invalidation action (use first site if available, otherwise skip)
    if (user.siteIds && user.siteIds.length > 0) {
      await this.eventLogService
        .create({
          siteId: user.siteIds[0], // Use first site for global actions
          userId: user.id,
          action: "cache_invalidate",
          entityType: "system",
          entityId: cacheType,
          description: `Cache invalidated: ${cacheType}`,
        })
        .catch((err) => console.error("Failed to log cache invalidation:", err));
    }

    return {
      success: true,
      message: `Cache invalidated: ${cacheType}`,
      cacheType,
      timestamp: new Date().toISOString(),
    };
  }

  // ==================== Collections ====================

  @Get("/collections")
  @Roles(UserRole.superadmin)
  async getCollections(@CurrentUser() user: { id: string }) {
    try {
      return await this.collectionService.findAll();
    } catch (error) {
      console.error("Error in getCollections controller:", error);
      throw error;
    }
  }

  @Get("/collections/picker")
  @Roles(UserRole.superadmin)
  async collectionPicker(
    @Query("siteId") siteId?: string,
    @Query("townId") townId?: string
  ) {
    return this.collectionService.picker(siteId || undefined, townId || undefined);
  }

  @Get("/collections/:id")
  @Roles(UserRole.superadmin)
  async getCollection(@Param("id") id: string, @CurrentUser() user: { id: string }) {
    // Don't allow fetching with "new" as ID
    if (id === "new") {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_COLLECTION);
    }
    return this.collectionService.findOne(id);
  }

  @Post("/collections")
  @Roles(UserRole.superadmin)
  async createCollection(@Body() dto: CreateCollectionDto, @CurrentUser() user: { id: string }) {
    const result = await this.collectionService.create(dto);

    // Log the action
    await this.eventLogService
      .create({
        siteId: (user as any).siteIds?.[0] || "", // Use first site if available
        userId: user.id,
        action: "create",
        entityType: "collection",
        entityId: result.id,
        description: `Collection created: ${result.slug}`,
      })
      .catch((err) => console.error("Failed to log create collection:", err));

    return result;
  }

  @Put("/collections/:id")
  @Roles(UserRole.superadmin)
  async updateCollection(
    @Param("id") id: string,
    @Body() dto: UpdateCollectionDto,
    @CurrentUser() user: { id: string }
  ) {
    const oldCollection = await this.collectionService.findOne(id);
    const result = await this.collectionService.update(id, dto);

    // Log the action
    await this.eventLogService
      .create({
        siteId: (user as any).siteIds?.[0] || "",
        userId: user.id,
        action: "update",
        entityType: "collection",
        entityId: id,
        description: `Collection updated: ${result.slug}`,
      })
      .catch((err) => console.error("Failed to log update collection:", err));

    return result;
  }

  @Delete("/collections/:id")
  @Roles(UserRole.superadmin)
  async deleteCollection(@Param("id") id: string, @CurrentUser() user: { id: string }) {
    const collection = await this.collectionService.findOne(id);
    await this.collectionService.delete(id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: (user as any).siteIds?.[0] || "",
        userId: user.id,
        action: "delete",
        entityType: "collection",
        entityId: id,
        description: `Collection deleted: ${collection.slug}`,
      })
      .catch((err) => console.error("Failed to log delete collection:", err));

    return { success: true };
  }

  // Collection Items

  @Post("/collections/:collectionId/items")
  @Roles(UserRole.superadmin)
  async addCollectionItem(
    @Param("collectionId") collectionId: string,
    @Body() dto: Omit<CreateCollectionItemDto, "collectionId">,
    @CurrentUser() user: { id: string }
  ) {
    const result = await this.collectionService.addItem({
      ...dto,
      collectionId,
    });

    const siteId = (user as { siteIds?: string[] }).siteIds?.[0];
    if (siteId) {
      await this.eventLogService
        .create({
          siteId,
          userId: user.id,
          action: "create",
          entityType: "collectionItem",
          entityId: result.id,
          description: `Collection item added to collection ${collectionId}`,
        })
        .catch((err) => console.error("Failed to log add collection item:", err));
    }

    return result;
  }

  @Put("/collections/items/:itemId")
  @Roles(UserRole.superadmin)
  async updateCollectionItem(
    @Param("itemId") itemId: string,
    @Body() dto: UpdateCollectionItemDto,
    @CurrentUser() user: { id: string }
  ) {
    const result = await this.collectionService.updateItem(itemId, dto);

    const siteId = (user as { siteIds?: string[] }).siteIds?.[0];
    if (siteId) {
      await this.eventLogService
        .create({
          siteId,
          userId: user.id,
          action: "update",
          entityType: "collectionItem",
          entityId: itemId,
          description: `Collection item updated`,
        })
        .catch((err) => console.error("Failed to log update collection item:", err));
    }

    return result;
  }

  @Delete("/collections/items/:itemId")
  @Roles(UserRole.superadmin)
  async deleteCollectionItem(@Param("itemId") itemId: string, @CurrentUser() user: { id: string }) {
    await this.collectionService.deleteItem(itemId);

    const siteId = (user as { siteIds?: string[] }).siteIds?.[0];
    if (siteId) {
      await this.eventLogService
        .create({
          siteId,
          userId: user.id,
          action: "delete",
          entityType: "collectionItem",
          entityId: itemId,
          description: `Collection item deleted`,
        })
        .catch((err) => console.error("Failed to log delete collection item:", err));
    }

    return { success: true };
  }

  @Put("/collections/:collectionId/items/reorder")
  @Roles(UserRole.superadmin)
  async reorderCollectionItems(
    @Param("collectionId") collectionId: string,
    @Body() body: { itemIds: string[] },
    @CurrentUser() user: { id: string }
  ) {
    const result = await this.collectionService.reorderItems(collectionId, body.itemIds);

    const siteId = (user as { siteIds?: string[] }).siteIds?.[0];
    if (siteId) {
      await this.eventLogService
        .create({
          siteId,
          userId: user.id,
          action: "update",
          entityType: "collection",
          entityId: collectionId,
          description: `Collection items reordered`,
        })
        .catch((err) => console.error("Failed to log reorder collection items:", err));
    }

    return result;
  }

  @Put("/collections/:collectionId/items")
  @Roles(UserRole.superadmin)
  async updateCollectionItems(
    @Param("collectionId") collectionId: string,
    @Body()
    body: {
      items: Array<{
        id?: string;
        placeId?: string | null;
        eventId?: string | null;
        order: number;
        isHighlighted?: boolean;
        translations?: Array<{
          lang: string;
          titleOverride?: string | null;
          descriptionOverride?: string | null;
          imageOverride?: string | null;
        }>;
      }>;
    },
    @CurrentUser() user: { id: string }
  ) {
    if (!body || !Array.isArray(body.items)) {
      throw new BadRequestException("items array is required");
    }
    // Convert lang strings to Lang enum
    const itemsWithLangEnum = body.items.map((item) => ({
      ...item,
      translations: item.translations?.map((t) => ({
        ...t,
        lang: t.lang as Lang, // Lang enum from Prisma
      })),
    }));

    const result = await this.collectionService.updateItems(collectionId, itemsWithLangEnum);

    const siteId = (user as { siteIds?: string[] }).siteIds?.[0];
    if (siteId) {
      await this.eventLogService
        .create({
          siteId,
          userId: user.id,
          action: "update",
          entityType: "collection",
          entityId: collectionId,
          description: `Collection items updated (${body.items.length} items)`,
        })
        .catch((err) => console.error("Failed to log update collection items:", err));
    }

    return result;
  }

  // ==================== Feature Subscriptions ====================

  @Get("/places/:placeId/floorplan-entitlement")
  async getFloorplanEntitlement(
    @Param("placeId") placeId: string,
    @Query("siteId") siteId: string,
    @CurrentUser() user: { id: string }
  ) {
    return this.featureSubscriptionService.getFloorplanEntitlement(placeId, siteId);
  }

  @Post("/feature-subscriptions")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async createFeatureSubscription(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Body() dto: CreateFeatureSubscriptionDto
  ) {
    if (!user.siteIds?.includes(dto.siteId)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
    }

    // Note: Free account check is handled in the frontend (feature gate is hidden)
    // and in the backend via getFloorplanGate which returns "locked" state for free accounts.
    // This prevents the API call from being made in the first place.

    const result = await this.featureSubscriptionService.create(dto);

    // Log the action
    await this.eventLogService
      .create({
        siteId: dto.siteId,
        userId: user.id,
        action: "create",
        entityType: "featureSubscription",
        entityId: result.id,
        description: generateCreateDescription("featureSubscription", null, {
          featureKey: dto.featureKey,
          planKey: dto.planKey,
          scope: dto.scope,
          billingPeriod: dto.billingPeriod,
        }),
      })
      .catch((err) => console.error("Failed to log create feature subscription:", err));

    return result;
  }

  @Put("/feature-subscriptions/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async updateFeatureSubscription(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Param("id") id: string,
    @Body() dto: UpdateFeatureSubscriptionDto
  ) {
    // Get existing subscription for event log
    const existingSub = await this.prisma.featureSubscription.findUnique({
      where: { id },
    });

    if (!existingSub) {
      throw new NotFoundException(`Feature subscription with id ${id} not found`);
    }

    if (!user.siteIds?.includes(existingSub.siteId)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
    }

    const result = await this.featureSubscriptionService.update(id, dto);

    // Log the action - include scope change if applicable
    const changes: any = {};
    if (dto.planKey && dto.planKey !== existingSub.planKey) {
      changes.planKey = { from: existingSub.planKey, to: dto.planKey };
    }
    if (dto.billingPeriod && dto.billingPeriod !== existingSub.billingPeriod) {
      changes.billingPeriod = { from: existingSub.billingPeriod, to: dto.billingPeriod };
    }
    if (dto.status && dto.status !== existingSub.status) {
      changes.status = { from: existingSub.status, to: dto.status };
    }
    if (dto.scope && dto.scope !== existingSub.scope) {
      changes.scope = { from: existingSub.scope, to: dto.scope };
    }

    await this.eventLogService
      .create({
        siteId: existingSub.siteId,
        userId: user.id,
        action: "update",
        entityType: "featureSubscription",
        entityId: id,
        description: generateUpdateDescription(
          "featureSubscription",
          null,
          existingSub,
          result,
          changes
        ),
      })
      .catch((err) => console.error("Failed to log update feature subscription:", err));

    return result;
  }

  @Post("/feature-subscriptions/:id/cancel")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async cancelFeatureSubscription(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Param("id") id: string
  ) {
    const existingSub = await this.prisma.featureSubscription.findUnique({
      where: { id },
    });

    if (!existingSub) {
      throw new NotFoundException(`Feature subscription with id ${id} not found`);
    }

    if (!user.siteIds?.includes(existingSub.siteId)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
    }

    const result = await this.featureSubscriptionService.cancel(id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: existingSub.siteId,
        userId: user.id,
        action: "update",
        entityType: "featureSubscription",
        entityId: id,
        description: `Feature subscription cancelled (scope: ${existingSub.scope}, feature: ${existingSub.featureKey}, plan: ${existingSub.planKey})`,
      })
      .catch((err) => console.error("Failed to log cancel feature subscription:", err));

    return result;
  }

  @Post("/feature-subscriptions/:id/suspend")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async suspendFeatureSubscription(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Param("id") id: string
  ) {
    const existingSub = await this.prisma.featureSubscription.findUnique({
      where: { id },
    });

    if (!existingSub) {
      throw new NotFoundException(`Feature subscription with id ${id} not found`);
    }

    if (!user.siteIds?.includes(existingSub.siteId)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
    }

    const result = await this.featureSubscriptionService.suspend(id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: existingSub.siteId,
        userId: user.id,
        action: "update",
        entityType: "featureSubscription",
        entityId: id,
        description: `Feature subscription suspended (scope: ${existingSub.scope}, feature: ${existingSub.featureKey}, plan: ${existingSub.planKey})`,
      })
      .catch((err) => console.error("Failed to log suspend feature subscription:", err));

    return result;
  }

  @Post("/feature-subscriptions/:id/resume")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async resumeFeatureSubscription(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Param("id") id: string
  ) {
    const existingSub = await this.prisma.featureSubscription.findUnique({
      where: { id },
    });

    if (!existingSub) {
      throw new NotFoundException(`Feature subscription with id ${id} not found`);
    }

    if (!user.siteIds?.includes(existingSub.siteId)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
    }

    const result = await this.featureSubscriptionService.resume(id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: existingSub.siteId,
        userId: user.id,
        action: "update",
        entityType: "featureSubscription",
        entityId: id,
        description: `Feature subscription resumed (scope: ${existingSub.scope}, feature: ${existingSub.featureKey}, plan: ${existingSub.planKey})`,
      })
      .catch((err) => console.error("Failed to log resume feature subscription:", err));

    return result;
  }

  @Get("/sites/:siteId/feature-subscriptions")
  async getSiteFeatureSubscriptions(
    @Param("siteId") siteId: string,
    @CurrentUser() user: { id: string; siteIds: string[] }
  ) {
    if (!user.siteIds?.includes(siteId)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
    }
    return this.featureSubscriptionService.getBySite(siteId);
  }

  @Get("/places/:placeId/feature-subscriptions")
  async getPlaceFeatureSubscriptions(
    @Param("placeId") placeId: string,
    @CurrentUser() user: { id: string }
  ) {
    return this.featureSubscriptionService.getByPlace(placeId);
  }

  @Get("/feature-subscriptions")
  @Roles(UserRole.superadmin, UserRole.admin)
  async getAllFeatureSubscriptions(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Query("scope") scope?: "place" | "site" | "all",
    @Query("status") status?: "active" | "past_due" | "canceled" | "all",
    @Query("featureKey") featureKey?: "FLOORPLANS" | "all",
    @Query("siteId") siteId?: string,
    @Query("placeId") placeId?: string,
    @Query("q") q?: string,
    @Query("take") take?: string,
    @Query("skip") skip?: string
  ) {
    // If siteId is provided, check access
    if (siteId && !user.siteIds?.includes(siteId)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_SITE_ACCESS);
    }

    return this.featureSubscriptionService.getAll({
      scope: scope as any,
      status: status as any,
      featureKey: featureKey as any,
      siteId,
      placeId,
      q,
      take: take ? parseInt(take, 10) : undefined,
      skip: skip ? parseInt(skip, 10) : undefined,
    });
  }

  @Delete("/feature-subscriptions/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async deleteFeatureSubscription(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Param("id") id: string
  ) {
    // Get existing subscription for event log before deletion
    const existing = await this.prisma.featureSubscription.findUnique({
      where: { id },
    });

    const result = await this.featureSubscriptionService.delete(id);

    // Log the action
    if (existing) {
      await this.eventLogService
        .create({
          siteId: existing.siteId,
          userId: user.id,
          action: "delete",
          entityType: "featureSubscription",
          entityId: id,
          description: generateDeleteDescription("featureSubscription", null, {
            featureKey: existing.featureKey,
            planKey: existing.planKey,
          }),
        })
        .catch((err) => console.error("Failed to log delete feature subscription:", err));
    }

    return result;
  }

  // ==================== Floorplans ====================

  @Get("/places/:placeId/floorplans")
  async getFloorplans(@Param("placeId") placeId: string, @CurrentUser() user: { id: string }) {
    return this.floorplanService.findAll(placeId, user.id);
  }

  @Get("/floorplans/:id")
  async getFloorplan(@Param("id") id: string, @CurrentUser() user: { id: string }) {
    return this.floorplanService.findOne(id, user.id);
  }

  @Post("/floorplans")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async createFloorplan(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Body() dto: CreateFloorplanDto
  ) {
    // Get place to get siteId for event log
    const place = await this.prisma.place.findUnique({
      where: { id: dto.placeId },
      select: { siteId: true },
    });

    const result = await this.floorplanService.create(dto, user.id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: place?.siteId || user.siteIds[0] || "",
        userId: user.id,
        action: "create",
        entityType: "floorplan",
        entityId: result.id,
        description: generateCreateDescription("floorplan", null, { title: result.title }),
      })
      .catch((err) => console.error("Failed to log create floorplan:", err));

    return result;
  }

  @Put("/floorplans/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async updateFloorplan(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Param("id") id: string,
    @Body() dto: UpdateFloorplanDto
  ) {
    // Get existing floorplan for event log
    const existing = await this.floorplanService.findOne(id, user.id);
    const result = await this.floorplanService.update(id, dto, user.id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: existing.place.siteId,
        userId: user.id,
        action: "update",
        entityType: "floorplan",
        entityId: id,
        description: generateUpdateDescription("floorplan", null, existing, result),
      })
      .catch((err) => console.error("Failed to log update floorplan:", err));

    return result;
  }

  @Delete("/floorplans/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async deleteFloorplan(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Param("id") id: string
  ) {
    // Get existing floorplan for event log before deletion
    const existing = await this.floorplanService.findOne(id, user.id);
    const result = await this.floorplanService.delete(id, user.id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: existing.place.siteId,
        userId: user.id,
        action: "delete",
        entityType: "floorplan",
        entityId: id,
        description: generateDeleteDescription("floorplan", null, { title: existing.title }),
      })
      .catch((err) => console.error("Failed to log delete floorplan:", err));

    return result;
  }

  // ==================== Floorplan Pins ====================

  @Get("/floorplans/:floorplanId/pins")
  async getFloorplanPins(
    @Param("floorplanId") floorplanId: string,
    @CurrentUser() user: { id: string }
  ) {
    return this.floorplanPinService.findAll(floorplanId, user.id);
  }

  @Get("/floorplan-pins/:id")
  async getFloorplanPin(@Param("id") id: string, @CurrentUser() user: { id: string }) {
    return this.floorplanPinService.findOne(id, user.id);
  }

  @Post("/floorplan-pins")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async createFloorplanPin(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Body() dto: CreateFloorplanPinDto
  ) {
    // Get floorplan to get siteId for event log
    const floorplan = await this.floorplanService.findOne(dto.floorplanId, user.id);
    const result = await this.floorplanPinService.create(dto, user.id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: floorplan.place.siteId,
        userId: user.id,
        action: "create",
        entityType: "floorplanPin",
        entityId: result.id,
        description: generateCreateDescription("floorplanPin", null, {
          label: result.label,
          floorplanId: dto.floorplanId,
        }),
      })
      .catch((err) => console.error("Failed to log create floorplan pin:", err));

    return result;
  }

  @Put("/floorplan-pins/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async updateFloorplanPin(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Param("id") id: string,
    @Body() dto: UpdateFloorplanPinDto
  ) {
    // Get existing pin for event log
    const existing = await this.floorplanPinService.findOne(id, user.id);
    const result = await this.floorplanPinService.update(id, dto, user.id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: existing.floorplan.place.siteId,
        userId: user.id,
        action: "update",
        entityType: "floorplanPin",
        entityId: id,
        description: generateUpdateDescription("floorplanPin", null, existing, result),
      })
      .catch((err) => console.error("Failed to log update floorplan pin:", err));

    return result;
  }

  @Delete("/floorplan-pins/:id")
  @Roles(UserRole.superadmin, UserRole.admin, UserRole.editor)
  async deleteFloorplanPin(
    @CurrentUser() user: { id: string; siteIds: string[] },
    @Param("id") id: string
  ) {
    // Get existing pin for event log before deletion
    const existing = await this.floorplanPinService.findOne(id, user.id);
    const result = await this.floorplanPinService.delete(id, user.id);

    // Log the action
    await this.eventLogService
      .create({
        siteId: existing.floorplan.place.siteId,
        userId: user.id,
        action: "delete",
        entityType: "floorplanPin",
        entityId: id,
        description: generateDeleteDescription("floorplanPin", null, { label: existing.label }),
      })
      .catch((err) => console.error("Failed to log delete floorplan pin:", err));

    return result;
  }

  /**
   * Category list/reorder scope: "global" or a region id the actor can read.
   * Legacy clients only sent siteId — treat that as region scope.
   */
  private async resolveCategoryScope(
    user: { id: string; role: UserRole; siteIds: string[] },
    scopeParam?: string | null,
    siteIdParam?: string | null
  ): Promise<"global" | string> {
    const raw = (scopeParam ?? siteIdParam ?? "").trim();
    if (!raw || raw === "global") {
      return "global";
    }
    await this.rbacService.assertReadableSite(user.id, raw);
    return raw;
  }
}

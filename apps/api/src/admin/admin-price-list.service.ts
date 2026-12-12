import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { UserRole } from "@prisma/client";
import { ERROR_MESSAGES } from "../common/constants/error-messages";

export interface PriceListBlock {
  title: string;
  items: Array<{
    label: string;
    price: number | null;
    note?: string;
    imageUrl?: string | null;
  }>;
}

export interface UpdatePriceListDto {
  lang: string;
  blocks: PriceListBlock[];
  currency?: string;
  note?: string | null;
  isActive?: boolean;
  isEnabled?: boolean;
  requireAuth?: boolean;
}

@Injectable()
export class AdminPriceListService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Get price list for a place + language (admin)
   */
  async getPriceList(
    placeId: string,
    siteId: string,
    lang: string,
    userId?: string
  ): Promise<any> {
    const normalizedLang = this.normalizeLang(lang);

    const place = await this.prisma.place.findFirst({
      where: {
        id: placeId,
        siteId,
      },
    });

    if (!place) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_PLACE);
    }

    if (userId) {
      const hasAccess = await this.hasPlaceAccess(userId, placeId, siteId);
      if (!hasAccess) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_PLACE_ACCESS);
      }
    }

    const priceList = await this.prisma.placePriceList.findUnique({
      where: {
        placeId_lang: {
          placeId,
          lang: normalizedLang,
        },
      },
    });

    return priceList || null;
  }

  /**
   * Upsert price list for a place + language (admin)
   */
  async upsertPriceList(
    placeId: string,
    siteId: string,
    dto: UpdatePriceListDto,
    userId?: string
  ): Promise<any> {
    const normalizedLang = this.normalizeLang(dto.lang);

    const place = await this.prisma.place.findFirst({
      where: {
        id: placeId,
        siteId,
      },
    });

    if (!place) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_PLACE);
    }

    if (userId) {
      const hasAccess = await this.hasPlaceAccess(userId, placeId, siteId);
      if (!hasAccess) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_NO_PLACE_ACCESS);
      }
    }

    this.validateBlocks(dto.blocks);

    const data: any = {
      placeId,
      lang: normalizedLang,
      blocks: dto.blocks,
    };

    if (dto.currency !== undefined) {
      data.currency = dto.currency;
    }
    if (dto.note !== undefined) {
      data.note = dto.note;
    }
    if (dto.isActive !== undefined) {
      data.isActive = dto.isActive;
    }
    if (dto.isEnabled !== undefined) {
      data.isEnabled = dto.isEnabled;
    }
    if (dto.requireAuth !== undefined) {
      data.requireAuth = dto.requireAuth;
    }

    return this.prisma.placePriceList.upsert({
      where: {
        placeId_lang: {
          placeId,
          lang: normalizedLang,
        },
      },
      update: data,
      create: data,
    });
  }

  private normalizeLang(lang: string | undefined): string {
    const trimmed = String(lang || "hu")
      .trim()
      .toLowerCase()
      .split("-")[0];
    if (!trimmed || trimmed.length > 8) {
      throw new BadRequestException("Invalid language code");
    }
    return trimmed;
  }

  private validateBlocks(blocks: PriceListBlock[]): void {
    if (!Array.isArray(blocks)) {
      throw new BadRequestException("Blocks must be an array");
    }

    for (const block of blocks) {
      if (!block.title || typeof block.title !== "string") {
        throw new BadRequestException("Each block must have a title");
      }

      if (!Array.isArray(block.items)) {
        throw new BadRequestException("Each block must have an items array");
      }

      for (const item of block.items) {
        if (!item.label || typeof item.label !== "string") {
          throw new BadRequestException("Each item must have a label");
        }

        if (item.price !== null && item.price !== undefined) {
          if (typeof item.price !== "number") {
            throw new BadRequestException("Price must be a number or null");
          }
          if (item.price < 0) {
            throw new BadRequestException("Price cannot be negative");
          }
          if (item.price > 9999999) {
            throw new BadRequestException("Price cannot exceed 9,999,999");
          }
        }

        if (item.imageUrl !== undefined && item.imageUrl !== null) {
          if (typeof item.imageUrl !== "string") {
            throw new BadRequestException("imageUrl must be a string or null");
          }
        }
      }
    }
  }

  private async hasPlaceAccess(userId: string, placeId: string, siteId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) {
      return false;
    }

    if (user.role === UserRole.superadmin) {
      return true;
    }

    const siteMembership = await this.prisma.siteMembership.findUnique({
      where: {
        siteId_userId: {
          siteId,
          userId,
        },
      },
    });

    if (
      siteMembership &&
      (siteMembership.role === "siteadmin" || siteMembership.role === "editor")
    ) {
      return true;
    }

    const placeMembership = await this.prisma.placeMembership.findUnique({
      where: {
        placeId_userId: {
          placeId,
          userId,
        },
      },
    });

    if (
      placeMembership &&
      (placeMembership.role === "owner" ||
        placeMembership.role === "manager" ||
        placeMembership.role === "editor")
    ) {
      return true;
    }

    const place = await this.prisma.place.findUnique({
      where: { id: placeId },
      select: { ownerId: true },
    });

    if (place?.ownerId === userId) {
      return true;
    }

    return false;
  }
}

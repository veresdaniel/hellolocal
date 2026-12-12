import { Injectable, NotFoundException, ForbiddenException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { ERROR_MESSAGES } from "../common/constants/error-messages";

@Injectable()
export class PlacesPriceListService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Get price list for a place + language (public)
   * Only returns if:
   * - place.hasPriceList is true
   * - isEnabled is true
   * - isActive is true
   * - has at least one block with at least one item
   * - requireAuth is false OR user is authenticated (handled by controller/guard)
   */
  private async findPriceListRow(placeId: string, lang: string) {
    return this.prisma.placePriceList.findUnique({
      where: {
        placeId_lang: {
          placeId,
          lang,
        },
      },
      include: {
        place: {
          select: {
            id: true,
            siteId: true,
            isActive: true,
            hasPriceList: true,
          },
        },
      },
    });
  }

  /** Prefer requested lang; fall back to hu, then any active row for the place. */
  private async resolvePriceListRow(placeId: string, lang: string) {
    const exact = await this.findPriceListRow(placeId, lang);
    if (exact) return exact;
    if (lang !== "hu") {
      const hungarian = await this.findPriceListRow(placeId, "hu");
      if (hungarian) return hungarian;
    }
    return this.prisma.placePriceList.findFirst({
      where: { placeId },
      orderBy: { updatedAt: "desc" },
      include: {
        place: {
          select: {
            id: true,
            siteId: true,
            isActive: true,
            hasPriceList: true,
          },
        },
      },
    });
  }

  async getPriceList(
    placeId: string,
    siteId: string,
    lang: string,
    requireAuth: boolean = false
  ): Promise<any> {
    const normalizedLang = String(lang || "hu")
      .trim()
      .toLowerCase()
      .split("-")[0];

    const priceList = await this.resolvePriceListRow(placeId, normalizedLang);

    if (!priceList) {
      return null;
    }

    if (priceList.place.siteId !== siteId || !priceList.place.isActive) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_PLACE);
    }

    if (!priceList.place.hasPriceList) {
      return null;
    }

    if (!priceList.isEnabled) {
      return null;
    }

    if (!priceList.isActive) {
      return null;
    }

    const blocks = priceList.blocks as any[];
    if (!Array.isArray(blocks) || blocks.length === 0) {
      return null;
    }

    const hasContent = blocks.some((block) => {
      return Array.isArray(block.items) && block.items.length > 0;
    });

    if (!hasContent) {
      return null;
    }

    if (priceList.requireAuth && !requireAuth) {
      throw new ForbiddenException("Authentication required to view price list");
    }

    // Public payload: omit per-item imageUrl (admin-only CDN asset; no public image UI)
    const publicBlocks = blocks.map((block) => ({
      title: block.title,
      items: Array.isArray(block.items)
        ? block.items.map((item: any) => ({
            label: item.label,
            price: item.price ?? null,
            note: item.note,
          }))
        : [],
    }));

    return {
      id: priceList.id,
      placeId: priceList.placeId,
      lang: priceList.lang,
      currency: priceList.currency,
      blocks: publicBlocks,
      note: priceList.note,
    };
  }

  /**
   * Check if place has a valid price list for the given language (for hasPriceList flag)
   */
  async hasPriceList(placeId: string, siteId: string, lang: string): Promise<boolean> {
    const normalizedLang = String(lang || "hu")
      .trim()
      .toLowerCase()
      .split("-")[0];

    const place = await this.prisma.place.findFirst({
      where: {
        id: placeId,
        siteId,
        isActive: true,
        hasPriceList: true,
      },
      select: { id: true },
    });

    if (!place) {
      return false;
    }

    const priceList = await this.resolvePriceListRow(placeId, normalizedLang);

    if (!priceList) {
      return false;
    }

    if (!priceList.isEnabled || !priceList.isActive) {
      return false;
    }

    const blocks = priceList.blocks as any[];
    if (!Array.isArray(blocks) || blocks.length === 0) {
      return false;
    }

    return blocks.some((block) => Array.isArray(block.items) && block.items.length > 0);
  }
}

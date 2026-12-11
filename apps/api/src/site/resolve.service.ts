import { Injectable, NotFoundException } from "@nestjs/common";
import { SlugEntityType } from "@prisma/client";
import { Lang } from "../common/language-code";
import { PrismaService } from "../prisma/prisma.service";
import { SiteKeyResolverService } from "../site/site-key-resolver.service";
import { SlugResolverService } from "../slug/slug-resolver.service";
import { generateSlug } from "../slug/slug.helper";
import { ERROR_MESSAGES } from "../common/constants/error-messages";

export type ResolveResult = {
  siteId: string;
  lang: Lang;
  entityType: SlugEntityType;
  entityId: string;
  canonical: {
    lang: Lang;
    siteKey: string;
    slug: string;
    /** Place only: town path segment when the place belongs to a town. */
    townSlug?: string | null;
  };
  needsRedirect: boolean;
};

/**
 * General resolver service that handles both site and slug resolution.
 *
 * This service provides a unified interface for resolving:
 * - SiteKey -> siteId (with redirect support)
 * - Slug -> entity (with redirect and primary slug support)
 *
 * Returns canonical URL information for proper redirect handling.
 */
@Injectable()
export class ResolveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly siteResolver: SiteKeyResolverService,
    private readonly slugResolver: SlugResolverService
  ) {}

  /**
   * Resolves a site key and slug to entity information.
   *
   * @param args - Resolution arguments
   * @param args.lang - Language code
   * @param args.siteKey - Site key from URL
   * @param args.slug - Slug from URL
   * @returns Resolved entity information with canonical URL
   */
  async resolve(args: { lang: string; siteKey: string; slug: string }): Promise<ResolveResult> {
    const lang = args.lang as Lang;

    // Step 1: Resolve site (handles SiteKey redirects)
    const site = await this.siteResolver.resolve({ lang, siteKey: args.siteKey });

    // Step 2: Decode and normalize the slug
    // NestJS may auto-decode path params, but we handle both cases
    let decodedSlug = args.slug;
    try {
      decodedSlug = decodeURIComponent(args.slug);
    } catch {
      // If decoding fails, use original slug
      decodedSlug = args.slug;
    }

    // Normalize the slug (remove accents, convert to lowercase, etc.)
    // This handles cases where the URL contains accented characters but the DB has normalized slugs
    const normalizedSlug = generateSlug(decodedSlug);

    // Step 3: Resolve slug to entity
    // First, try to find the slug directly (using decoded version)
    let slugRecord = await this.prisma.slug.findUnique({
      where: { siteId_lang_slug: { siteId: site.siteId, lang: site.lang, slug: decodedSlug } },
      select: {
        id: true,
        slug: true,
        entityType: true,
        entityId: true,
        isPrimary: true,
        isActive: true,
        redirectToId: true,
        redirectTo: {
          select: {
            slug: true,
            isActive: true,
          },
        },
      },
    });

    // Fallback: If slug not found, try normalized version (handles accented characters)
    let shouldRedirectToNormalized = false;
    if ((!slugRecord || !slugRecord.isActive) && normalizedSlug !== decodedSlug && normalizedSlug) {
      const normalizedSlugRecord = await this.prisma.slug.findUnique({
        where: { siteId_lang_slug: { siteId: site.siteId, lang: site.lang, slug: normalizedSlug } },
        select: {
          id: true,
          slug: true,
          entityType: true,
          entityId: true,
          isPrimary: true,
          isActive: true,
          redirectToId: true,
          redirectTo: {
            select: {
              slug: true,
              isActive: true,
            },
          },
        },
      });

      if (normalizedSlugRecord && normalizedSlugRecord.isActive) {
        // Found normalized version - use it and mark for redirect
        slugRecord = normalizedSlugRecord;
        shouldRedirectToNormalized = true;
      }
    }

    if (!slugRecord || !slugRecord.isActive) {
      throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_SLUG);
    }

    let canonicalSlug: string;
    let slugRedirected = false;

    // Step 3: Handle slug redirects and non-primary slugs
    // Note: If we're redirecting from accented to normalized, slugRecord.slug is already the normalized version
    if (slugRecord.redirectToId && slugRecord.redirectTo?.isActive) {
      // Case 1: Slug redirects to another slug (canonical)
      canonicalSlug = slugRecord.redirectTo.slug;
      slugRedirected = true;
    } else if (!slugRecord.isPrimary) {
      // Case 2: Slug is not primary, find the primary slug for this entity
      const primarySlug = await this.prisma.slug.findFirst({
        where: {
          siteId: site.siteId,
          lang: site.lang,
          entityType: slugRecord.entityType,
          entityId: slugRecord.entityId,
          isPrimary: true,
          isActive: true,
        },
        select: { slug: true },
      });

      if (primarySlug) {
        canonicalSlug = primarySlug.slug;
        slugRedirected = true;
      } else {
        // Fallback: use the slugRecord.slug (which may be normalized if we're redirecting)
        canonicalSlug = slugRecord.slug;
        slugRedirected = false;
      }
    } else {
      // Case 3: Slug is primary and has no redirect
      // Use slugRecord.slug (which may be normalized if we're redirecting from accented version)
      canonicalSlug = slugRecord.slug;
      slugRedirected = false;
    }

    // Step 4: Build canonical URL information
    const canonicalSiteKey = site.canonicalSiteKey ?? args.siteKey;
    // Redirect if site redirected, slug redirected, or we're redirecting from accented to normalized slug
    const needsRedirect = Boolean(site.redirected || slugRedirected || shouldRedirectToNormalized);

    let townSlug: string | null = null;
    if (slugRecord.entityType === SlugEntityType.place) {
      const place = await this.prisma.place.findUnique({
        where: { id: slugRecord.entityId },
        select: { townId: true },
      });
      if (place?.townId) {
        const townSlugRow = await this.prisma.slug.findFirst({
          where: {
            siteId: site.siteId,
            lang: site.lang,
            entityType: SlugEntityType.town,
            entityId: place.townId,
            isPrimary: true,
            isActive: true,
          },
          select: { slug: true },
        });
        townSlug = townSlugRow?.slug ?? null;
      }
    }

    return {
      siteId: site.siteId,
      lang: site.lang,
      entityType: slugRecord.entityType,
      entityId: slugRecord.entityId,
      canonical: {
        lang: site.lang,
        siteKey: canonicalSiteKey,
        slug: canonicalSlug, // This is already the normalized slug if shouldRedirectToNormalized is true
        townSlug,
      },
      needsRedirect,
    };
  }
}

import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from "@nestjs/common";
import { canEditCopy } from "../auth/copy-access";
import { PrismaService } from "../prisma/prisma.service";
import type { PlatformSettingsDto } from "./platform-settings.dto";
import { Lang } from "../common/language-code";
import { langOrDefault } from "../common/lang";
import { sanitizeImageUrl } from "../common/url-validation";
import { isMissingColumn } from "../common/prisma-column";
import { normalizeGaMeasurementId } from "../common/ga-measurement-id";
import { readPlatformMetaPixelId, resolveMetaPixelId } from "../common/meta-pixel-id";
import { resolvePublicFbAppId, readPlatformFbAppId } from "../common/platform-facebook-app";
import { UiCopyService } from "../ui-copy/ui-copy.service";
import { alignPlanMatrixAndPublicPlans } from "./plan-matrix-sync";
import { ERROR_MESSAGES } from "../common/constants/error-messages";
import { allowsCrawl } from "../seo/crawlability";
import { FREE_TRIAL_DAYS_KEY, parseFreeTrialDays } from "../common/free-trial";
import {
  CURRENCY_BY_LANG_DEFAULTS,
  CURRENCY_BY_LANG_KEY,
  DEFAULT_CURRENCIES,
  parseCurrencyByLang,
  type CurrencyByLang,
} from "../common/currency";
import {
  DEFAULT_SHARE_IMAGE_KEY,
  FALLBACK_SHARE_IMAGE_PATH,
  normalizeShareImageUrl,
} from "../common/default-share-image";
import {
  LANDING_IMAGES_KEY,
  parseLandingImages,
  type LandingImagesByLang,
} from "../common/landing-images";
import {
  PLATFORM_LANDING_CRAWLABLE_DEFAULT,
  PLATFORM_LANDING_CRAWLABLE_KEY,
} from "../common/platform-landing-crawlable";

function pickLang(lang: string): Lang {
  return langOrDefault(lang);
}

function deepMerge<T>(base: T, override: any): T {
  if (!override) return base;
  // kis, safe merge: objectok merge, egyéb felülír
  const isObj = (x: any) => x && typeof x === "object" && !Array.isArray(x);
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...(base as any) };
  for (const k of Object.keys(override)) {
    const bv = (out as any)[k];
    const ov = override[k];
    out[k] = isObj(bv) && isObj(ov) ? deepMerge(bv, ov) : ov;
  }
  return out;
}

/**
 * Public + admin platform settings (brand, SEO defaults, crawl flags, map, feature matrix).
 * Public readers use getPlatformSettings; admin writers go through AdminPlatformSettingsController.
 */
@Injectable()
export class PlatformSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uiCopy: UiCopyService
  ) {}

  /**
   * Resolve public platform payload for a lang + optional siteKey (`"default"` → implicit site).
   * Includes seo.defaultShareImage cascade, landingIndexable (platform.landingCrawlable only), and brand.
   * No auth — consumed by public API / SSR.
   */
  /** Active curator list for this public slug, including a renamed former slug. */
  private async matchPublicCollectionSlug(slug: string): Promise<string | null> {
    const row = await this.prisma.collection.findFirst({
      where: {
        isActive: true,
        OR: [{ slug }, { formerSlugs: { has: slug } }],
      },
      select: { slug: true },
    });
    return row?.slug ?? null;
  }

  async getPlatformSettings(args: {
    lang: string;
    siteKey?: string;
  }): Promise<PlatformSettingsDto> {
    const lang = pickLang(args.lang);
    const siteKey = args.siteKey;

    let siteId: string;
    let resolvedSiteKey: string;
    let siteKeyRedirected = false;

    // 1) Site feloldás siteKey alapján (nyelvesített) vagy default site
    if (!siteKey) {
      // Single-site mode: use default site
      const defaultSlug = process.env.DEFAULT_SITE_SLUG ?? "etyek-budai";
      let defaultSite = await this.prisma.site.findUnique({
        where: { slug: defaultSlug },
        select: { id: true, slug: true, isActive: true },
      });

      // If default site doesn't exist or is inactive, use first active site
      if (!defaultSite || !defaultSite.isActive) {
        defaultSite = await this.prisma.site.findFirst({
          where: { isActive: true },
          select: { id: true, slug: true, isActive: true },
          orderBy: { createdAt: "asc" }, // Use oldest active site as fallback
        });

        if (!defaultSite) {
          throw new NotFoundException(
            "No active site found. Please create at least one active site."
          );
        }
      }

      siteId = defaultSite.id;
      resolvedSiteKey = defaultSite.slug;
    } else {
      // Multi-site mode: lookup SiteKey (follow redirectToId / non-primary → latest)
      const sk = await this.prisma.siteKey.findFirst({
        where: {
          lang,
          slug: siteKey,
          isActive: true,
        },
        orderBy: [
          { isPrimary: "desc" },
          { createdAt: "asc" },
        ],
        select: {
          siteId: true,
          slug: true,
          isActive: true,
          isPrimary: true,
          redirectToId: true,
          redirectTo: { select: { slug: true, isActive: true, siteId: true } },
        },
      });
      if (!sk || !sk.isActive) {
        // Fallback: try to find site by internal slug
        const site = await this.prisma.site.findUnique({
          where: { slug: siteKey },
          select: { id: true, slug: true },
        });
        if (!site) {
          const collectionSlug = await this.matchPublicCollectionSlug(siteKey);
          if (collectionSlug) {
            return { kind: "collection", slug: collectionSlug } as unknown as PlatformSettingsDto;
          }
          throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_SITE);
        }
        siteId = site.id;
        resolvedSiteKey = site.slug;
      } else if (sk.redirectToId && sk.redirectTo?.isActive) {
        siteId = sk.redirectTo.siteId;
        resolvedSiteKey = sk.redirectTo.slug;
        siteKeyRedirected = sk.redirectTo.slug !== siteKey;
      } else if (!sk.isPrimary) {
        const primary = await this.prisma.siteKey.findFirst({
          where: { siteId: sk.siteId, lang, isPrimary: true, isActive: true },
          select: { slug: true },
        });
        siteId = sk.siteId;
        resolvedSiteKey = primary?.slug || sk.slug;
        siteKeyRedirected = Boolean(primary && primary.slug !== siteKey);
      } else {
        siteId = sk.siteId;
        resolvedSiteKey = sk.slug;
        siteKeyRedirected = sk.slug !== siteKey;
      }
    }

    // 2) SiteInstance (siteId+lang) + Site(+translation) + Brand
    // landingHtml may be absent until the migration runs on live; keep serving the map.
    const siteSelectBase = {
      id: true,
      isCrawlable: true,
      languages: true,
      lat: true,
      lng: true,
      zoom: true,
      brand: {
        select: {
          name: true,
          logoUrl: true,
          faviconUrl: true,
          theme: true,
          placeholders: true,
          mapDefaults: true,
        },
      },
      translations: {
        select: {
          lang: true,
          name: true,
          shortDescription: true,
          description: true,
          heroImage: true,
          seoTitle: true,
          seoDescription: true,
          seoImage: true,
          seoKeywords: true,
        },
      },
      siteInstances: {
        select: { lang: true, isDefault: true, mapConfig: true, features: true },
      },
      subscription: {
        select: { ladderSuspended: true },
      },
    } as const;

    const siteSelectWithLanding = {
      ...siteSelectBase,
      translations: {
        select: {
          ...siteSelectBase.translations.select,
          landingHtml: true,
          listIntroHtml: true,
          listIntroImage: true,
        },
      },
    } as const;

    const siteSelectWithLandingOnly = {
      ...siteSelectBase,
      translations: {
        select: {
          ...siteSelectBase.translations.select,
          landingHtml: true,
        },
      },
    } as const;

    // Cast select: live DB / generated client may lag migrations (landingHtml, listIntro, ladder).
    let site: any;
    try {
      site = await this.prisma.site.findUnique({
        where: { id: siteId },
        select: siteSelectWithLanding as any,
      });
    } catch (error) {
      const listIntroMissing =
        isMissingColumn(error, "listIntroHtml") || isMissingColumn(error, "listIntroImage");
      if (
        !isMissingColumn(error, "landingHtml") &&
        !listIntroMissing &&
        !isMissingColumn(error)
      ) {
        throw error;
      }
      try {
        site = await this.prisma.site.findUnique({
          where: { id: siteId },
          select: (listIntroMissing ? siteSelectWithLandingOnly : siteSelectBase) as any,
        });
      } catch (retryError) {
        // visitor-ladder subscription columns may also be unmigrated on live
        if (!isMissingColumn(retryError)) throw retryError;
        const { subscription: _subscription, ...withoutSub } = siteSelectBase;
        site = await this.prisma.site.findUnique({
          where: { id: siteId },
          select: withoutSub as any,
        });
      }
    }
    if (!site) throw new NotFoundException(ERROR_MESSAGES.NOT_FOUND_SITE);
    if (!site.brand) throw new NotFoundException("Site has no brand assigned");

    let siteGaMeasurementId: string | null = null;
    let siteMetaPixelId: string | null = null;
    let siteFbAppId: string | null = null;
    try {
      const gaRow = await this.prisma.site.findUnique({
        where: { id: siteId },
        select: { gaMeasurementId: true, metaPixelId: true, fbAppId: true } as any,
      });
      const raw = (gaRow as { gaMeasurementId?: string | null } | null)?.gaMeasurementId;
      const pixelRaw = (gaRow as { metaPixelId?: string | null } | null)?.metaPixelId;
      siteMetaPixelId = resolveMetaPixelId(pixelRaw, await readPlatformMetaPixelId(this.prisma));
      siteFbAppId = await resolvePublicFbAppId(
        this.prisma,
        (gaRow as { fbAppId?: string | null } | null)?.fbAppId
      );
      if (raw) {
        try {
          siteGaMeasurementId = normalizeGaMeasurementId(raw);
        } catch {
          siteGaMeasurementId = null;
        }
      }
    } catch (error) {
      if (!isMissingColumn(error, "gaMeasurementId")) throw error;
    }

    let siteTheme: unknown = null;
    try {
      const themeRow = await this.prisma.site.findUnique({
        where: { id: siteId },
        select: { theme: true } as any,
      });
      siteTheme = (themeRow as { theme?: unknown } | null)?.theme ?? null;
    } catch (error) {
      if (!isMissingColumn(error, "theme")) throw error;
    }

    const published = site.languages?.length ? site.languages : ["hu", "en", "de"];
    const translations = (site.translations || []) as Array<{
      lang: string;
      name?: string | null;
      shortDescription?: string | null;
      description?: string | null;
      heroImage?: string | null;
      landingHtml?: string | null;
      listIntroHtml?: string | null;
      listIntroImage?: string | null;
      seoTitle?: string | null;
      seoDescription?: string | null;
      seoImage?: string | null;
      seoKeywords?: string[] | null;
    }>;
    const t =
      translations.find((item) => item.lang === lang) ||
      translations.find((item) => item.lang === published[0]) ||
      translations.find((item) => item.lang === Lang.hu) ||
      translations[0];
    const instances = (site.siteInstances || []) as Array<{
      lang: string;
      isDefault?: boolean;
      mapConfig?: unknown;
      features?: unknown;
    }>;
    const instance =
      instances.find((item) => item.lang === lang) ||
      instances.find((item) => item.isDefault) ||
      instances[0] ||
      null;

    // 3) Defaults (app-level hardcoded)
    const appDefaults = {
      seo: { indexable: true },
      placeholders: {
        placeCard: null,
        placeHero: null,
        eventCard: null,
        avatar: null,
      },
      map: {
        provider: "osm" as const,
        style: null,
        center: null as any,
        zoom: null as any,
        bounds: null as any,
        cluster: true as any,
        marker: null as any,
      },
      features: {
        events: true,
        blog: true,
        knowledgeBase: true,
        cookieConsent: true,
      },
    };

    // 4) Brand defaults → SiteInstance overrides
    const brandPlaceholders = (site.brand?.placeholders ?? {}) as any;
    const brandMapDefaults = (site.brand?.mapDefaults ?? {}) as any;

    // Get SiteInstance (default or first one, or null if none exist)
    const instanceFeatures = (instance?.features ?? {}) as any;
    const instanceMap = (instance?.mapConfig ?? {}) as any;

    const mergedMap = deepMerge(deepMerge(appDefaults.map, brandMapDefaults), instanceMap);
    if (site.lat != null && site.lng != null) {
      mergedMap.center = { lat: site.lat, lng: site.lng };
      const frame = mergedMap as { lat?: number; lng?: number };
      frame.lat = site.lat;
      frame.lng = site.lng;
    }
    if (site.zoom != null) {
      mergedMap.zoom = site.zoom;
    }
    const mergedFeatures = deepMerge(appDefaults.features, instanceFeatures) as any;

    // Placeholders come from Brand only (not from SiteInstance)
    // Map placeholders from brand format to DTO format
    const placeholdersDto = {
      placeCard:
        brandPlaceholders.defaultPlaceholderCardImage ?? appDefaults.placeholders.placeCard,
      placeHero:
        brandPlaceholders.defaultPlaceholderDetailHeroImage ?? appDefaults.placeholders.placeHero,
      eventCard:
        brandPlaceholders.defaultEventPlaceholderCardImage ?? appDefaults.placeholders.eventCard,
      avatar: brandPlaceholders.brandBadgeIcon ?? appDefaults.placeholders.avatar,
    };

    // Region home follows the site switch. Global off forces region/content pages off.
    // Platform marketing landing is independent (own AppSetting).
    const globalCrawlability = await this.getGlobalCrawlability();
    const indexable = allowsCrawl(globalCrawlability, site.isCrawlable);
    const landingIndexable = (await this.getLandingCrawlability()) === true;

    // Get feature matrix overrides from Brand (for pricing page)
    const brand = await this.prisma.brand.findFirst({
      orderBy: { createdAt: "asc" },
      select: { planOverrides: true, placePlanOverrides: true },
    });

    return {
      lang,
      languages: published,
      siteKey: resolvedSiteKey,
      siteKeyRedirected,
      site: {
        id: site.id,
        name: t?.name ?? "(missing translation)",
        shortDescription: t?.shortDescription ?? null,
        description: t?.description ?? null,
        heroImage: t?.heroImage ?? null,
        landingHtml: t?.landingHtml ?? null,
        listIntroHtml: t?.listIntroHtml ?? null,
        listIntroImage: t?.listIntroImage ?? null,
      },
      brand: {
        name: site.brand?.name ?? "HelloLocal",
        logoUrl: site.brand?.logoUrl ?? null,
        faviconUrl: site.brand?.faviconUrl ?? null,
        theme: site.brand?.theme ?? null,
      },
      siteTheme,
      seo: {
        defaultTitle: t?.seoTitle ?? null,
        defaultDescription: t?.seoDescription ?? null,
        defaultImage: t?.seoImage ?? null,
        defaultKeywords: Array.isArray(t?.seoKeywords)
          ? t.seoKeywords.filter((k): k is string => typeof k === "string" && k.trim().length > 0)
          : [],
        indexable: !!indexable,
        globalIndexable: globalCrawlability,
        landingIndexable,
      },
      placeholders: placeholdersDto,
      map: mergedMap,
      features: {
        events: mergedFeatures?.enableEvents ?? appDefaults.features.events,
        blog: mergedFeatures?.enableBlog ?? appDefaults.features.blog,
        knowledgeBase: mergedFeatures?.enableStaticPages ?? appDefaults.features.knowledgeBase,
        cookieConsent: mergedFeatures?.cookieConsent ?? appDefaults.features.cookieConsent,
      },
      featureMatrix: {
        planOverrides: (brand?.planOverrides as any) || null,
        placePlanOverrides: (brand?.placePlanOverrides as any) || null,
      },
      visitorHold: site.subscription?.ladderSuspended === true,
      platform: await this.getPlatformLocaleSettings(),
      analytics: {
        gaMeasurementId: siteGaMeasurementId,
        metaPixelId: siteMetaPixelId,
        fbAppId: siteFbAppId,
      },
    };
  }

  /**
   * Get global crawlability setting from AppSetting
   */
  async getGlobalCrawlability(): Promise<boolean> {
    const setting = await this.prisma.appSetting.findUnique({
      where: { key: "globalCrawlability" },
    });

    if (setting && setting.type === "boolean") {
      return setting.value === "true";
    }

    return true; // Default: crawlable
  }

  /**
   * Platform marketing landing only (hellolocal.hu overview). Default off.
   */
  async getLandingCrawlability(): Promise<boolean> {
    const setting = await this.prisma.appSetting.findUnique({
      where: { key: PLATFORM_LANDING_CRAWLABLE_KEY },
    });

    if (setting && setting.type === "boolean") {
      return setting.value === "true";
    }

    return PLATFORM_LANDING_CRAWLABLE_DEFAULT;
  }

  /**
   * Get platform settings (locale, currency, timeFormat, weekStartsOn) from AppSetting
   */
  async getPlatformLocaleSettings(): Promise<{
    locale: string;
    currency: string;
    timeFormat: "24h" | "12h";
    weekStartsOn: number;
    defaultShareImage: string | null;
    fbAppId: string | null;
    landingImages: LandingImagesByLang;
    freeTrialDays: number;
    currencies: Array<{ code: string; name: string; plural: string; symbol: string | null }>;
    currencyByLang: CurrencyByLang;
  }> {
    // Get platform settings from AppSetting
    const [
      localeSetting,
      currencySetting,
      timeFormatSetting,
      weekStartsOnSetting,
      shareImageSetting,
      landingImagesSetting,
      freeTrialSetting,
      currencyByLangSetting,
      currencyRows,
    ] = await Promise.all([
      this.prisma.appSetting.findUnique({ where: { key: "platform.locale" } }),
      this.prisma.appSetting.findUnique({ where: { key: "platform.currency" } }),
      this.prisma.appSetting.findUnique({ where: { key: "platform.timeFormat" } }),
      this.prisma.appSetting.findUnique({ where: { key: "platform.weekStartsOn" } }),
      this.prisma.appSetting.findUnique({ where: { key: DEFAULT_SHARE_IMAGE_KEY } }),
      this.prisma.appSetting.findUnique({ where: { key: LANDING_IMAGES_KEY } }),
      this.prisma.appSetting.findUnique({ where: { key: FREE_TRIAL_DAYS_KEY } }),
      this.prisma.appSetting.findUnique({ where: { key: CURRENCY_BY_LANG_KEY } }),
      this.prisma.currency.findMany({ orderBy: { code: "asc" } }),
    ]);

    // Idempotent seed if migration not applied yet / empty table.
    let currencies = currencyRows;
    if (!currencies.length) {
      for (const row of DEFAULT_CURRENCIES) {
        await this.prisma.currency.upsert({
          where: { code: row.code },
          create: {
            code: row.code,
            name: row.name,
            plural: row.plural,
            symbol: row.symbol ?? null,
          },
          update: {},
        });
      }
      currencies = await this.prisma.currency.findMany({ orderBy: { code: "asc" } });
    }

    const currencyByLang = parseCurrencyByLang(currencyByLangSetting?.value);
    const configuredShare = normalizeShareImageUrl(shareImageSetting?.value);
    const platformFbAppId = await readPlatformFbAppId(this.prisma);
    return {
      fbAppId: platformFbAppId,
      locale: localeSetting?.value || "hu-HU",
      currency: currencySetting?.value || "HUF",
      timeFormat: (timeFormatSetting?.value === "12h" ? "12h" : "24h") as "24h" | "12h",
      weekStartsOn: weekStartsOnSetting?.value ? parseInt(weekStartsOnSetting.value, 10) : 1,
      defaultShareImage: configuredShare || FALLBACK_SHARE_IMAGE_PATH,
      landingImages: parseLandingImages(landingImagesSetting?.value),
      freeTrialDays: parseFreeTrialDays(freeTrialSetting?.value),
      currencies: currencies.map((row) => ({
        code: row.code,
        name: row.name,
        plural: row.plural,
        symbol: row.symbol,
      })),
      currencyByLang: currencyByLang || CURRENCY_BY_LANG_DEFAULTS,
    };
  }

  /**
   * Get map settings for a site (admin)
   * Uses SiteInstance mapConfig (falls back to Brand mapDefaults if no SiteInstance config)
   */
  async getMapSettings(siteId: string) {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { lat: true, lng: true, zoom: true, brand: { select: { mapDefaults: true } } },
    });
    const siteInstance = await this.prisma.siteInstance.findFirst({
      where: { siteId },
      orderBy: { isDefault: "desc" },
    });
    const config = (siteInstance?.mapConfig ?? {}) as {
      townId?: string | null;
      lat?: number | null;
      lng?: number | null;
      zoom?: number | null;
    };
    const defaults = (site?.brand?.mapDefaults ?? {}) as {
      townId?: string | null;
      lat?: number | null;
      lng?: number | null;
      zoom?: number | null;
    };
    return {
      townId: config.townId || defaults.townId || null,
      lat: site?.lat ?? config.lat ?? defaults.lat ?? null,
      lng: site?.lng ?? config.lng ?? defaults.lng ?? null,
      zoom: site?.zoom ?? config.zoom ?? defaults.zoom ?? null,
    };
  }

  /**
   * Set map settings for a site (admin)
   * Updates the default SiteInstance's mapConfig
   */
  async setMapSettings(
    siteId: string,
    settings: {
      townId?: string | null;
      lat?: number | null;
      lng?: number | null;
      zoom?: number | null;
    }
  ) {
    // Get or create default SiteInstance
    let siteInstance = await this.prisma.siteInstance.findFirst({
      where: {
        siteId,
        isDefault: true,
      },
    });

    if (!siteInstance) {
      // Create default SiteInstance with first available language
      const site = await this.prisma.site.findUnique({
        where: { id: siteId },
        include: { translations: true },
      });

      if (!site) {
        throw new BadRequestException(`Site with ID ${siteId} not found`);
      }

      const firstLang = site.translations[0]?.lang || Lang.hu;

      siteInstance = await this.prisma.siteInstance.create({
        data: {
          siteId,
          lang: firstLang,
          isDefault: true,
          mapConfig: {},
        },
      });
    }

    // Update mapConfig
    const currentConfig = (siteInstance.mapConfig as any) || {};
    const newConfig: any = {
      ...currentConfig,
    };

    if (settings.townId !== undefined) {
      newConfig.townId = settings.townId;
    }
    if (settings.lat !== undefined) {
      newConfig.lat = settings.lat;
    }
    if (settings.lng !== undefined) {
      newConfig.lng = settings.lng;
    }
    if (settings.zoom !== undefined) {
      newConfig.zoom = settings.zoom;
    }

    await this.prisma.$transaction([
      this.prisma.site.update({
        where: { id: siteId },
        data: {
          ...(settings.lat !== undefined ? { lat: settings.lat } : {}),
          ...(settings.lng !== undefined ? { lng: settings.lng } : {}),
          ...(settings.zoom !== undefined
            ? {
                zoom:
                  settings.zoom == null || Number.isNaN(settings.zoom)
                    ? null
                    : Math.min(20, Math.max(1, settings.zoom)),
              }
            : {}),
        },
      }),
      this.prisma.siteInstance.update({
        where: { id: siteInstance.id },
        data: { mapConfig: newConfig },
      }),
    ]);

    return this.getMapSettings(siteId);
  }

  /**
   * Get platform settings for a site (admin)
   * Returns all languages' settings in a format compatible with AdminAppSettingsService
   */
  async getPlatformSettingsForAdmin(siteId: string) {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      include: {
        brand: true,
        translations: true,
        siteInstances: {
          orderBy: { isDefault: "desc" },
        },
      },
    });

    if (!site) {
      throw new BadRequestException(`Site with ID ${siteId} not found`);
    }

    if (!site.brand) {
      throw new BadRequestException(`Site ${siteId} has no brand assigned`);
    }

    // Get brand assets
    const brand = site.brand;
    const placeholders = (brand.placeholders as any) || {};

    // Initialize with defaults
    const siteName: Record<string, string> = { hu: "HelloLocal", en: "HelloLocal", de: "HelloLocal" };
    const siteDescription: Record<string, string> = { hu: "", en: "", de: "" };
    const seoTitle: Record<string, string> = { hu: "", en: "", de: "" };
    const seoDescription: Record<string, string> = { hu: "", en: "", de: "" };
    const isCrawlable = site.isCrawlable;

    // Get language-specific content from SiteTranslation
    for (const translation of site.translations) {
      const lang = translation.lang;
      siteName[lang] = translation.name || "HelloLocal";
      siteDescription[lang] = translation.description || "";
      seoTitle[lang] = translation.seoTitle || "";
      seoDescription[lang] = translation.seoDescription || "";
    }

    return {
      siteName,
      siteDescription,
      seoTitle,
      seoDescription,
      isCrawlable,
      defaultPlaceholderCardImage: placeholders.defaultPlaceholderCardImage || null,
      defaultPlaceholderDetailHeroImage: placeholders.defaultPlaceholderDetailHeroImage || null,
      defaultEventPlaceholderCardImage: placeholders.defaultEventPlaceholderCardImage || null,
      brandBadgeIcon: placeholders.brandBadgeIcon || null,
      faviconUrl: brand.faviconUrl || null,
    };
  }

  /**
   * Set platform settings for a site (admin)
   * Updates Brand for brand assets, SiteTranslation for language-specific content, and SiteInstance for runtime features
   */
  async setPlatformSettings(
    siteId: string,
    settings: {
      siteName?: Record<string, string | undefined>;
      siteDescription?: Record<string, string | undefined>;
      seoTitle?: Record<string, string | undefined>;
      seoDescription?: Record<string, string | undefined>;
      isCrawlable?: boolean;
      defaultPlaceholderCardImage?: string | null;
      defaultPlaceholderDetailHeroImage?: string | null;
      defaultEventPlaceholderCardImage?: string | null;
      brandBadgeIcon?: string | null;
      faviconUrl?: string | null;
    }
  ) {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      include: {
        brand: true,
        translations: true,
        siteInstances: true,
      },
    });

    if (!site) {
      throw new BadRequestException(`Site with ID ${siteId} not found`);
    }

    if (!site.brand) {
      throw new BadRequestException(`Site ${siteId} has no brand assigned`);
    }

    // Update Brand (brand assets)
    const brandUpdates: any = {};
    const placeholders: any = (site.brand.placeholders as any) || {};

    if (settings.faviconUrl !== undefined) {
      const sanitizedUrl =
        settings.faviconUrl && settings.faviconUrl.trim() !== ""
          ? sanitizeImageUrl(settings.faviconUrl)
          : null;
      if (settings.faviconUrl && settings.faviconUrl.trim() !== "" && !sanitizedUrl) {
        throw new BadRequestException(
          "Invalid favicon URL. Only http:// and https:// URLs are allowed."
        );
      }
      brandUpdates.faviconUrl = sanitizedUrl;
    }

    if (settings.defaultPlaceholderCardImage !== undefined) {
      const sanitizedUrl =
        settings.defaultPlaceholderCardImage && settings.defaultPlaceholderCardImage.trim() !== ""
          ? sanitizeImageUrl(settings.defaultPlaceholderCardImage)
          : null;
      if (
        settings.defaultPlaceholderCardImage &&
        settings.defaultPlaceholderCardImage.trim() !== "" &&
        !sanitizedUrl
      ) {
        throw new BadRequestException(
          "Invalid defaultPlaceholderCardImage URL. Only http:// and https:// URLs are allowed."
        );
      }
      placeholders.defaultPlaceholderCardImage = sanitizedUrl;
      brandUpdates.placeholders = placeholders;
    }

    if (settings.defaultPlaceholderDetailHeroImage !== undefined) {
      const sanitizedUrl =
        settings.defaultPlaceholderDetailHeroImage &&
        settings.defaultPlaceholderDetailHeroImage.trim() !== ""
          ? sanitizeImageUrl(settings.defaultPlaceholderDetailHeroImage)
          : null;
      if (
        settings.defaultPlaceholderDetailHeroImage &&
        settings.defaultPlaceholderDetailHeroImage.trim() !== "" &&
        !sanitizedUrl
      ) {
        throw new BadRequestException(
          "Invalid defaultPlaceholderDetailHeroImage URL. Only http:// and https:// URLs are allowed."
        );
      }
      placeholders.defaultPlaceholderDetailHeroImage = sanitizedUrl;
      brandUpdates.placeholders = placeholders;
    }

    if (settings.defaultEventPlaceholderCardImage !== undefined) {
      const sanitizedUrl =
        settings.defaultEventPlaceholderCardImage &&
        settings.defaultEventPlaceholderCardImage.trim() !== ""
          ? sanitizeImageUrl(settings.defaultEventPlaceholderCardImage)
          : null;
      if (
        settings.defaultEventPlaceholderCardImage &&
        settings.defaultEventPlaceholderCardImage.trim() !== "" &&
        !sanitizedUrl
      ) {
        throw new BadRequestException(
          "Invalid defaultEventPlaceholderCardImage URL. Only http:// and https:// URLs are allowed."
        );
      }
      placeholders.defaultEventPlaceholderCardImage = sanitizedUrl;
      brandUpdates.placeholders = placeholders;
    }

    if (settings.brandBadgeIcon !== undefined) {
      const sanitizedUrl =
        settings.brandBadgeIcon && settings.brandBadgeIcon.trim() !== ""
          ? sanitizeImageUrl(settings.brandBadgeIcon)
          : null;
      if (settings.brandBadgeIcon && settings.brandBadgeIcon.trim() !== "" && !sanitizedUrl) {
        throw new BadRequestException(
          "Invalid brandBadgeIcon URL. Only http:// and https:// URLs are allowed."
        );
      }
      placeholders.brandBadgeIcon = sanitizedUrl;
      brandUpdates.placeholders = placeholders;
    }

    if (Object.keys(brandUpdates).length > 0) {
      await this.prisma.brand.update({
        where: { id: site.brand.id },
        data: brandUpdates,
      });
    }

    // Update SiteTranslation (language-specific content: name, description, SEO)
    const languages = site.languages?.length ? site.languages : [Lang.hu, Lang.en, Lang.de];
    for (const lang of languages) {
      let translation = site.translations.find((t) => t.lang === lang);

      if (!translation) {
        // Create SiteTranslation if it doesn't exist
        translation = await this.prisma.siteTranslation.create({
          data: {
            siteId,
            lang,
            name: settings.siteName?.[lang] || "HelloLocal",
            description: settings.siteDescription?.[lang] || null,
            seoTitle: settings.seoTitle?.[lang] || null,
            seoDescription: settings.seoDescription?.[lang] || null,
          },
        });
      } else {
        // Update existing SiteTranslation
        const updates: any = {};
        if (settings.siteName !== undefined && settings.siteName[lang] !== undefined) {
          updates.name = settings.siteName[lang] || "HelloLocal";
        }
        if (
          settings.siteDescription !== undefined &&
          settings.siteDescription[lang] !== undefined
        ) {
          updates.description = settings.siteDescription[lang] || null;
        }
        if (settings.seoTitle !== undefined && settings.seoTitle[lang] !== undefined) {
          updates.seoTitle = settings.seoTitle[lang] || null;
        }
        if (settings.seoDescription !== undefined && settings.seoDescription[lang] !== undefined) {
          updates.seoDescription = settings.seoDescription[lang] || null;
        }

        if (Object.keys(updates).length > 0) {
          await this.prisma.siteTranslation.update({
            where: { id: translation.id },
            data: updates,
          });
        }
      }
    }

    // Update SiteInstance (runtime features: isCrawlable, enableEvents, etc.)
    // Use the default instance or first one if no default, or null if none exist
    let defaultInstance =
      site.siteInstances?.find((si) => si.isDefault) || site.siteInstances?.[0] || null;

    if (!defaultInstance) {
      // Create default SiteInstance if it doesn't exist
      defaultInstance = await this.prisma.siteInstance.create({
        data: {
          siteId,
          lang: Lang.hu, // Default to first language
          isDefault: true,
          features: {},
        },
      });
    }

    if (settings.isCrawlable !== undefined) {
      const features: any = (defaultInstance.features as any) || {};
      features.isCrawlable = settings.isCrawlable;

      await this.prisma.siteInstance.update({
        where: { id: defaultInstance.id },
        data: { features },
      });
      await this.prisma.site.update({
        where: { id: siteId },
        data: { isCrawlable: settings.isCrawlable },
      });
    }

    // Return fresh data from database
    return this.getPlatformSettingsForAdmin(siteId);
  }

  /**
   * Get feature matrix (plan overrides) - superadmin only
   * Returns the planOverrides from the first Brand (global setting)
   */
  async getFeatureMatrix() {
    // Get the first brand (assuming single brand for global settings)
    // In multi-brand scenarios, you might want to use a specific brand or create a global config table
    const brand = await this.prisma.brand.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true, planOverrides: true, placePlanOverrides: true },
    });

    if (!brand) {
      // Return empty overrides if no brand exists
      return { planOverrides: null, placePlanOverrides: null };
    }

    return {
      planOverrides: (brand.planOverrides as any) || null,
      placePlanOverrides: (brand.placePlanOverrides as any) || null,
    };
  }

  /**
   * Set feature matrix (plan overrides) - superadmin only
   * Updates planOverrides in the first Brand (global setting).
   * Finite FREE/BASIC/PRO limits are copied into publicPlans so plan-card
   * bullets stay in sync; UiMessage names/pitch are left alone.
   */
  async setFeatureMatrix(planOverrides: any, placePlanOverrides?: any, role?: string | null) {
    if (!canEditCopy({ role }, "platform")) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN_PLATFORM_SETTINGS_SUPERADMIN_ONLY);
    }
    // Get the first brand (assuming single brand for global settings)
    const brand = await this.prisma.brand.findFirst({
      orderBy: { createdAt: "asc" },
    });

    if (!brand) {
      throw new BadRequestException("No brand found. Please create a brand first.");
    }

    const updateData: any = {};
    if (planOverrides !== undefined) {
      updateData.planOverrides =
        planOverrides === null ? null : alignPlanMatrixAndPublicPlans(planOverrides);
    }
    if (placePlanOverrides !== undefined) {
      updateData.placePlanOverrides = placePlanOverrides;
    }

    await this.prisma.brand.update({
      where: { id: brand.id },
      data: updateData,
    });

    // Plan-card {{count}} lines read live numbers; bust ui-copy so SSR/public
    // copy reloads promptly after a matrix or publicPlans write.
    this.uiCopy.invalidatePublicCache();

    return this.getFeatureMatrix();
  }
}

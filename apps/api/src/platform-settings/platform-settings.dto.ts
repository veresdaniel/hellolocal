import { Lang } from "../common/language-code";

export type PlatformSettingsDto = {
  lang: Lang;
  languages: string[];
  siteKey: string;
  /** True when the requested URL siteKey should redirect to `siteKey`. */
  siteKeyRedirected?: boolean;

  site: {
    id: string;
    name: string;
    shortDescription?: string | null;
    description?: string | null;
    heroImage?: string | null;
    landingHtml?: string | null;
    listIntroHtml?: string | null;
    listIntroImage?: string | null;
  };

  brand: {
    name: string;
    logoUrl?: string | null;
    faviconUrl?: string | null;
    theme?: any; // Json
  };

  /** Per-site theme colors override (JSON). Null = use brand / defaults. */
  siteTheme?: any | null;

  seo: {
    defaultTitle?: string | null;
    defaultDescription?: string | null;
    defaultImage?: string | null;
    /** SiteTranslation.seoKeywords for region home meta keywords. */
    defaultKeywords?: string[];
    indexable: boolean; // region home: global && site switch
    globalIndexable: boolean; // master switch for region/content pages (landing is independent)
    /** Platform marketing landing (hellolocal.hu /:lang): platform.landingCrawlable only (not gated by global). */
    landingIndexable: boolean;
  };

  placeholders: {
    placeCard?: string | null;
    placeHero?: string | null;
    eventCard?: string | null;
    avatar?: string | null;
  };

  map: {
    // összeolvasztott map config (brand defaults + instance override)
    provider: "osm";
    style?: string | null;
    center?: { lat: number; lng: number } | null;
    zoom?: number | null;
    bounds?: { sw: { lat: number; lng: number }; ne: { lat: number; lng: number } } | null;
    cluster?: boolean | null;
    marker?: any; // Json
  };

  features: {
    events: boolean;
    blog: boolean;
    knowledgeBase: boolean;
    cookieConsent: boolean;
  };

  // Feature matrix overrides (for pricing page)
  featureMatrix?: {
    planOverrides?: any;
    placePlanOverrides?: any;
  };

  // Public map hidden by the visitor ladder. Places are not deleted.
  visitorHold?: boolean;

  // Platform settings (global)
  platform: {
    locale: string; // e.g., "hu-HU"
    currency: string; // e.g., "HUF" — fallback for places/products
    timeFormat: "24h" | "12h";
    weekStartsOn: number; // 0 = Sunday, 1 = Monday
    /** Platform-wide OG/share image fallback (AppSetting). */
    defaultShareImage?: string | null;
    /** Public platform Facebook App ID. Secret is never included. */
    fbAppId?: string | null;
    /**
     * Per-lang overview marketing images (Cloudinary URLs).
     * Slots: hero, maker, service, quiet, town, closing, share.
     */
    landingImages?: Record<string, Partial<Record<string, string>>> | null;
    /** Free-plan trial days before auto-suspend (shown on pricing). */
    freeTrialDays?: number;
    /** Extensible currency catalog for landing plan cards. */
    currencies?: Array<{
      code: string;
      name: string;
      plural: string;
      symbol: string | null;
    }>;
    /** Per UI-lang currency code for landing plan amounts. */
    currencyByLang?: Record<string, string>;
  };

  /**
   * Per-site GA4 ID for this site's public pages only.
   * Platform-wide ID is served from GET /api/app-settings/platform-ga (no fallback here).
   */
  analytics?: {
    gaMeasurementId?: string | null;
    metaPixelId?: string | null;
    fbAppId?: string | null;
  };
};

import type { Lang } from "../config";

export type PlatformSettings = {
  lang: Lang;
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
    theme?: any;
  };

  /** Per-site theme colors. Null = brand / code defaults. */
  siteTheme?: any | null;

  seo: {
    defaultTitle?: string | null;
    defaultDescription?: string | null;
    indexable: boolean;
  };

  placeholders: {
    placeCard?: string | null;
    placeHero?: string | null;
    eventCard?: string | null;
    avatar?: string | null;
  };

  map: {
    provider: "osm";
    style?: string | null;
    center?: { lat: number; lng: number } | null;
    zoom?: number | null;
    bounds?: { sw: { lat: number; lng: number }; ne: { lat: number; lng: number } } | null;
    cluster?: boolean | null;
    marker?: any;
  };

  features: {
    events: boolean;
    blog: boolean;
    knowledgeBase: boolean;
    cookieConsent: boolean;
  };

  visitorHold?: boolean;

  /** Per-site GA4 ID (platform ID is loaded separately on platform routes). */
  analytics?: {
    gaMeasurementId?: string | null;
  };
};

export type SiteOutletContext = {
  lang: Lang;
  siteKey: string;
  platform: PlatformSettings;
};

// src/app-settings/app-settings.controller.ts
import { Controller, Get, Headers, Query } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { AdminAppSettingsService } from "../admin/admin-app-settings.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  matchingPlatformHostEntry,
  readPlatformPublicHostEntries,
} from "../common/platform-public-host";
import { LIVE_DEMO_URL_KEY, normalizeLiveDemoUrl } from "../common/live-demo-url";
import { normalizeDomainHost } from "../common/domain-host";
import { readPlatformMetaPixelId } from "../common/meta-pixel-id";

/**
 * Public controller for app settings that don't require authentication
 * Excluded from rate limiting as these are frequently called during page load
 */
@Controller("/api")
@SkipThrottle({ default: true, strict: true })
export class AppSettingsController {
  constructor(
    private readonly appSettingsService: AdminAppSettingsService,
    private readonly prisma: PrismaService
  ) {}

  /**
   * Get default language - public endpoint, no authentication required
   */
  @Get("/app-settings/default-language")
  async getDefaultLanguage() {
    const lang = await this.appSettingsService.getDefaultLanguage();
    return { defaultLanguage: lang };
  }

  /**
   * Get active sites count - public endpoint, no authentication required
   * Returns the number of active sites to determine if multi-site URLs should be used
   */
  @Get("/app-settings/active-sites-count")
  async getActiveSitesCount() {
    const count = await this.prisma.site.count({
      where: { isActive: true },
    });
    return { count };
  }

  /**
   * Platform-wide GA4 measurement ID for platform public routes (overview, pricing,
   * multi-site list, login). Site routes use Site.gaMeasurementId instead — no fallback.
   */
  @Get("/app-settings/platform-ga")
  async getPlatformGa() {
    const gaMeasurementId = await this.appSettingsService.getPlatformGaMeasurementId();
    return { gaMeasurementId };
  }

  /** Platform Meta Pixel for pages that do not set their own. */
  @Get("/app-settings/platform-pixel")
  async getPlatformPixel() {
    const metaPixelId = await readPlatformMetaPixelId(this.prisma);
    return { metaPixelId };
  }

  /**
   * GTM for platform public hosts. Prefers the matching host-row container
   * (`hellolocal.hu hu GTM-…`), then the global platformGtmContainerId fallback.
   */
  @Get("/app-settings/platform-gtm")
  async getPlatformGtm(
    @Query("host") hostQuery?: string,
    @Headers("x-forwarded-host") forwardedHost?: string,
    @Headers("host") hostHeader?: string
  ) {
    const rawHost = hostQuery || forwardedHost || hostHeader || "";
    const host = normalizeDomainHost(String(rawHost).split(",")[0] || "");
    if (host) {
      const entries = await readPlatformPublicHostEntries(this.prisma);
      const match = matchingPlatformHostEntry(host, entries);
      if (match?.gtmContainerId) {
        return { gtmContainerId: match.gtmContainerId };
      }
    }
    const gtmContainerId = await this.appSettingsService.getPlatformGtmContainerId();
    return { gtmContainerId };
  }

  /**
   * Extra public platform hostnames. The first is the default origin.
   * hello-local.io stays available even when this list is empty.
   */
  /**
   * Where “see it live” opens. Empty means the region list.
   */
  @Get("/app-settings/live-demo")
  async getLiveDemo() {
    const row = await this.prisma.appSetting.findUnique({
      where: { key: LIVE_DEMO_URL_KEY },
    });
    const parsed = normalizeLiveDemoUrl(row?.value ?? "");
    return { url: "error" in parsed ? null : parsed.url || null };
  }

  @Get("/app-settings/platform-host")
  async getPlatformHost() {
    const entries = await readPlatformPublicHostEntries(this.prisma);
    const hosts = entries.map((entry) => entry.host);
    const host = hosts[0] ?? null;
    return { hosts, entries, host, origin: host ? `https://${host}` : null };
  }
}

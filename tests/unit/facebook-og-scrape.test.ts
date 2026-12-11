import { afterEach, describe, expect, it, vi } from "vitest";
import { FacebookOgScrapeService } from "../../apps/api/src/seo/facebook-og-scrape.service";
import {
  publicOriginFromHeaders,
  rebasePublicUrl,
} from "../../apps/api/src/seo/public-path.util";

function platformSettings(appId = "", appSecret = "") {
  return {
    findUnique: vi.fn().mockImplementation(async ({ where }: { where: { key: string } }) => {
      if (where.key === "platform.facebookAppId") return appId ? { value: appId } : null;
      if (where.key === "platform.facebookAppSecret") return appSecret ? { value: appSecret } : null;
      return null;
    }),
  };
}

function serviceWithPrisma(
  prisma: Record<string, unknown> = {}
) {
  return new FacebookOgScrapeService({
    site: { findUnique: vi.fn(), findFirst: vi.fn().mockResolvedValue(null) },
    place: { findFirst: vi.fn().mockResolvedValue(null) },
    event: { findFirst: vi.fn().mockResolvedValue(null) },
    collection: { findFirst: vi.fn().mockResolvedValue(null) },
    town: { findFirst: vi.fn().mockResolvedValue(null) },
    siteDomain: { findFirst: vi.fn().mockResolvedValue(null) },
    appSetting: platformSettings(),
    ...prisma,
  } as never);
}

describe("FacebookOgScrapeService", () => {
  const prevFrontend = process.env.FRONTEND_URL;

  afterEach(() => {
    if (prevFrontend === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = prevFrontend;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports not_configured without inventing success when the platform pair is missing", async () => {
    const svc = serviceWithPrisma();
    expect(await svc.isConfigured()).toBe(false);

    const result = await svc.scrapeUrls(["https://helloetyek.hu/hu"]);
    expect(result.configured).toBe(false);
    expect(result.ok).toBe(false);
    expect(result.results[0]?.status).toBe("not_configured");
    expect(result.results[0]?.message).toMatch(/platform pair/);
  });

  it("POSTs scrape=true with app token when the platform pair is set", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: "https://helloetyek.hu/hu" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await serviceWithPrisma({
      appSetting: platformSettings("1234567890", "secret456"),
    }).scrapeUrls(["https://helloetyek.hu/hu"]);
    expect(result.configured).toBe(true);
    expect(result.ok).toBe(true);
    expect(result.results[0]?.status).toBe("success");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0]?.[0] || "");
    expect(calledUrl).toContain("graph.facebook.com");
    expect(calledUrl).toContain("scrape=true");
    expect(calledUrl).toContain(encodeURIComponent("https://helloetyek.hu/hu"));
    expect(calledUrl).toContain(encodeURIComponent("1234567890|secret456"));
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
  });

  it("surfaces Graph API errors without claiming success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          error: { message: "Invalid URL", type: "OAuthException", code: 100 },
        }),
      })
    );

    const result = await serviceWithPrisma({
      appSetting: platformSettings("1234567890", "secret456"),
    }).scrapeUrls(["https://example.com/hu"]);
    expect(result.ok).toBe(false);
    expect(result.results[0]?.status).toBe("error");
    expect(result.results[0]?.message).toMatch(/Invalid URL/);
  });

  it("uses the region's own app secret when the platform pair is empty", async () => {
    const findUnique = vi.fn().mockResolvedValue({
      slug: "etyek",
      fbAppId: "regionApp",
      fbAppSecret: "regionSecret",
      primaryDomain: "helloetyek.hu",
      siteDomains: [],
      translations: [{ lang: "hu" }],
    });
    const findFirst = vi.fn().mockResolvedValue(null);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: "https://helloetyek.hu/hu" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await serviceWithPrisma({
      site: { findUnique, findFirst },
      place: { findFirst },
      event: { findFirst },
      collection: { findFirst },
      town: { findFirst },
      siteDomain: { findFirst },
    }).scrapeSite("site-1");
    expect(result.configured).toBe(true);
    expect(result.ok).toBe(true);
    const calledUrl = String(fetchMock.mock.calls[0]?.[0] || "");
    expect(calledUrl).toContain(encodeURIComponent("regionApp|regionSecret"));
  });

  it("builds site public URLs from primaryDomain", async () => {
    process.env.FRONTEND_URL = "https://hello-local.io";
    const findUnique = vi.fn().mockResolvedValue({
      slug: "etyek",
      primaryDomain: "helloetyek.hu",
      siteDomains: [],
      translations: [{ lang: "hu" }, { lang: "en" }],
    });
    const urls = await serviceWithPrisma({ site: { findUnique } }).urlsForSite("site-1");
    expect(urls).toEqual(["https://helloetyek.hu/hu", "https://helloetyek.hu/en"]);
  });

  it("falls back to platform FRONTEND_URL + slug when no custom domain", async () => {
    process.env.FRONTEND_URL = "https://hello-local.io";
    const findUnique = vi.fn().mockResolvedValue({
      slug: "etyek",
      primaryDomain: null,
      siteDomains: [],
      translations: [{ lang: "hu" }],
    });
    const urls = await serviceWithPrisma({ site: { findUnique } }).urlsForSite("site-1");
    expect(urls).toEqual(["https://hello-local.io/hu/etyek"]);
  });
});

describe("publicOriginFromHeaders (Nest ↔ socialMeta sync)", () => {
  const prev = process.env.FRONTEND_URL;

  afterEach(() => {
    if (prev === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = prev;
  });

  it("prefers request host over FRONTEND_URL for custom domains", () => {
    process.env.FRONTEND_URL = "https://hello-local.io";
    expect(
      publicOriginFromHeaders({
        host: "helloetyek.hu",
        "x-forwarded-proto": "https",
      })
    ).toBe("https://helloetyek.hu");
  });

  it("does not emit api.* as og origin", () => {
    process.env.FRONTEND_URL = "https://hello-local.io";
    expect(
      publicOriginFromHeaders({
        host: "api.hello-local.io",
        "x-forwarded-proto": "https",
      })
    ).toBe("https://hello-local.io");
  });

  it("rebases path URLs onto the request origin", () => {
    expect(rebasePublicUrl("https://hello-local.io/hu/etyek", "https://helloetyek.hu")).toBe(
      "https://helloetyek.hu/hu/etyek"
    );
    expect(rebasePublicUrl("/hu/etyek", "https://helloetyek.hu")).toBe(
      "https://helloetyek.hu/hu/etyek"
    );
  });
});

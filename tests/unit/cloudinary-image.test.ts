import { describe, expect, it } from "vitest";
import {
  isPlaceholderImageUrl,
  preferModernImageUrl,
} from "../../apps/web/src/seo/cloudinaryImage";

describe("preferModernImageUrl", () => {
  it("replaces picsum placeholders with the marketing fallback", () => {
    expect(
      preferModernImageUrl("https://picsum.photos/seed/etyek-budai-event/1600/900")
    ).toBe("/marketing/map-szeged-720.webp");
  });

  it("flags picsum URLs so list intro can skip them", () => {
    expect(isPlaceholderImageUrl("https://picsum.photos/seed/etyek-budai-hero/1800/900")).toBe(
      true
    );
    expect(isPlaceholderImageUrl("/marketing/side-street.webp")).toBe(false);
    expect(isPlaceholderImageUrl("https://res.cloudinary.com/demo/image/upload/v1/x.jpg")).toBe(
      false
    );
  });

  it("leaves same-origin paths unchanged", () => {
    expect(preferModernImageUrl("/marketing/side-street-720.webp")).toBe(
      "/marketing/side-street-720.webp"
    );
  });

  it("injects f_auto,q_auto into Cloudinary upload URLs", () => {
    const out = preferModernImageUrl(
      "https://res.cloudinary.com/demo/image/upload/v1/folder/pic.jpg",
      { width: 800 }
    );
    expect(out).toContain("/upload/w_800,f_auto,q_auto/");
    expect(out).toContain("folder/pic.jpg");
  });
});

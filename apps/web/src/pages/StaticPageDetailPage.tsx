// src/pages/StaticPageDetailPage.tsx
import { useEffect, useMemo, useRef } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSiteContext } from "../app/site/useSiteContext";
import { getStaticPage } from "../api/static-pages.api";
import { getPlatformSettings } from "../api/places.api";
import { usePublicPixelOverride } from "../context/PublicPixelContext";
import { useSeo } from "../seo/useSeo";
import { absoluteCanonical } from "../seo/canonical";
import { resolveSeoFields, stripHtml } from "../seo/resolveSeoFields";
import { PublicPageSkeleton } from "../components/PublicSkeleton";
import { NotFoundPage } from "./NotFoundPage";
import { hasVisibleHtml } from "../utils/hasVisibleHtml";
import "../styles/story.css";
import { FloatingHeader } from "../components/FloatingHeader";
import { HAS_MULTIPLE_SITES, type Lang} from "../app/config";
import { ShortcodeRenderer } from "../components/ShortcodeRenderer";
import { useAuth } from "../contexts/AuthContext";
import { isSuperadmin } from "../utils/roleHelpers";
import { usePublishedLanguages } from "../hooks/useContentLanguages";

export function StaticPageDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { lang, siteKey } = useSiteContext();
  const { isAuthenticated, user } = useAuth();
  const safeLang = lang ?? "hu";

  // Get siteKey for API call (only if multi-site mode)
  const effectiveSiteKey = HAS_MULTIPLE_SITES ? siteKey : undefined;

  const {
    data: staticPage,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["staticPage", safeLang, id, effectiveSiteKey],
    queryFn: () => getStaticPage(safeLang, id!, effectiveSiteKey),
    enabled: !!id,
  });
  usePublicPixelOverride(staticPage?.metaPixelId ?? null, Boolean(staticPage));

  // Load site settings for SEO
  const { data: platformSettings } = useQuery({
    queryKey: ["platformSettings", safeLang, siteKey],
    queryFn: () => getPlatformSettings(safeLang, siteKey),
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  const pageUrl = absoluteCanonical();
  const siteUrl = typeof window !== "undefined" ? window.location.origin : "";
  const languages = usePublishedLanguages();
  const robots =
    (staticPage?.seo?.indexable ?? platformSettings?.globalIndexable ?? platformSettings?.isCrawlable) ===
    false
      ? "noindex, nofollow"
      : "index, follow";

  // Defer client SEO until content is ready so loading fallbacks do not clobber SSR.
  const seo = useMemo(() => {
    if (isLoading || !staticPage) return undefined;
    const resolved = resolveSeoFields(
      {
        seoTitle: staticPage.seo?.title,
        seoDescription: staticPage.seo?.description,
        seoImage: staticPage.seo?.image,
        title: staticPage.title,
        description: staticPage.content,
      },
      {
        title: t("public.staticPages.title"),
        description: platformSettings?.seoDescription || t("public.staticPages.title"),
      }
    );
    return {
      title: resolved.title,
      description: resolved.description,
      image: resolved.image,
      keywords: staticPage.seo?.keywords || [],
      canonical: pageUrl,
      robots,
      og: {
        type: "article" as const,
        title: resolved.title,
        description: resolved.description,
        image: resolved.image,
      },
      twitter: {
        card: (resolved.image ? "summary_large_image" : "summary") as
          | "summary_large_image"
          | "summary",
        title: resolved.title,
        description: resolved.description,
        image: resolved.image,
      },
      schemaOrg: {
        type: "WebPage" as const,
        data: {
          name: resolved.title,
          description: stripHtml(resolved.description),
          url: pageUrl,
          inLanguage: safeLang,
          isPartOf: platformSettings?.siteName
            ? {
                name: platformSettings.siteName,
                url: siteUrl,
              }
            : undefined,
        },
      },
    };
  }, [
    isLoading,
    staticPage,
    pageUrl,
    robots,
    safeLang,
    siteUrl,
    platformSettings?.seoDescription,
    platformSettings?.siteName,
    t,
  ]);

  useSeo(seo, {
    siteName: platformSettings?.siteName,
    languages,
    lang: safeLang,
  });

  // Ref for HTML content container
  const contentRef = useRef<HTMLDivElement>(null);

  // Make images and videos responsive in HTML content
  useEffect(() => {
    const makeMediaResponsive = (container: HTMLElement | null) => {
      if (!container) return;

      // Make all images responsive and add lazy loading with skeleton
      const images = container.querySelectorAll("img");
      images.forEach((img) => {
        // Skip if already wrapped
        if (img.parentElement?.classList.contains("image-skeleton-wrapper")) {
          return;
        }

        img.style.maxWidth = "100%";
        img.style.height = "auto";
        img.style.display = "block";
        img.style.margin = "16px auto";
        img.style.opacity = "0";
        img.style.transition = "opacity 0.3s ease-in-out";

        if (!img.hasAttribute("loading")) {
          img.setAttribute("loading", "lazy");
        }

        // Create wrapper with skeleton
        const wrapper = document.createElement("div");
        wrapper.className = "image-skeleton-wrapper";
        wrapper.style.position = "relative";
        wrapper.style.width = "100%";
        wrapper.style.margin = "16px auto";

        // Create skeleton
        const skeleton = document.createElement("div");
        skeleton.className = "image-skeleton";
        skeleton.style.width = "100%";
        skeleton.style.height = img.getAttribute("height") || "auto";
        skeleton.style.minHeight = "200px";
        skeleton.style.background = "linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%)";
        skeleton.style.backgroundSize = "200% 100%";
        skeleton.style.animation = "skeleton-loading 1.5s ease-in-out infinite";
        skeleton.style.borderRadius = "4px";

        // Insert wrapper before image
        img.parentNode?.insertBefore(wrapper, img);
        wrapper.appendChild(skeleton);
        wrapper.appendChild(img);

        // Handle image load
        const handleLoad = () => {
          img.style.opacity = "1";
          skeleton.remove();
          wrapper.style.minHeight = "";
        };

        if (img.complete) {
          handleLoad();
        } else {
          img.addEventListener("load", handleLoad, { once: true });
          img.addEventListener(
            "error",
            () => {
              img.style.opacity = "1";
              skeleton.remove();
              wrapper.style.minHeight = "";
            },
            { once: true }
          );
        }
      });

      // Make all videos responsive
      const videos = container.querySelectorAll("video");
      videos.forEach((video) => {
        video.style.maxWidth = "100%";
        video.style.height = "auto";
        video.style.display = "block";
        video.style.margin = "16px auto";
      });

      // Make iframes responsive (for embedded videos)
      const iframes = container.querySelectorAll("iframe");
      iframes.forEach((iframe) => {
        iframe.style.maxWidth = "100%";
        iframe.style.height = "auto";
        iframe.style.display = "block";
        iframe.style.margin = "16px auto";
        // Maintain aspect ratio for iframes (16:9)
        const wrapper = document.createElement("div");
        wrapper.style.position = "relative";
        wrapper.style.paddingBottom = "56.25%"; // 16:9 aspect ratio
        wrapper.style.height = "0";
        wrapper.style.overflow = "hidden";
        wrapper.style.margin = "16px auto";
        iframe.style.position = "absolute";
        iframe.style.top = "0";
        iframe.style.left = "0";
        iframe.style.width = "100%";
        iframe.style.height = "100%";
        iframe.parentNode?.insertBefore(wrapper, iframe);
        wrapper.appendChild(iframe);
      });
    };

    makeMediaResponsive(contentRef.current);

    // Add skeleton animation CSS if not already added
    if (!document.getElementById("skeleton-animation-style")) {
      const style = document.createElement("style");
      style.id = "skeleton-animation-style";
      style.textContent = `
        @keyframes skeleton-loading {
          0% {
            background-position: 200% 0;
          }
          100% {
            background-position: -200% 0;
          }
        }
      `;
      document.head.appendChild(style);
    }
  }, [staticPage?.content]);

  // Static pages admin is superadmin-only
  const canEditStaticPage =
    isAuthenticated && !!user && isSuperadmin(user.role);

  if (error || (!isLoading && (!staticPage || !hasVisibleHtml(staticPage.content)))) {
    return <NotFoundPage />;
  }

  if (!staticPage) {
    return (
      <>
        <FloatingHeader />
        <PublicPageSkeleton withHero={false} label={t("common.loading")} />
      </>
    );
  }

  // Build edit URL if user can edit
  const editUrl = canEditStaticPage && id ? `/${lang}/admin/static-pages?edit=${id}` : undefined;

  const categoryLabel =
    staticPage.category === "blog"
      ? t("admin.categoryBlog")
      : staticPage.category === "tudastar"
        ? t("admin.categoryTudastar")
        : staticPage.category === "infok"
          ? t("admin.categoryInfok")
          : staticPage.category;

  return (
    <>
      <FloatingHeader editUrl={editUrl} showEditButton={canEditStaticPage} />
      <div className="story">
        <div className="story__sky" aria-hidden="true" />
        <article className="story__sheet">
          {categoryLabel ? <p className="story__eyebrow">{categoryLabel}</p> : null}
          <h1>{staticPage.title}</h1>
          <div className="story__body" ref={contentRef}>
            <ShortcodeRenderer
              content={staticPage.content}
              lang={safeLang}
              siteKey={effectiveSiteKey || "default"}
            />
          </div>
        </article>
      </div>
    </>
  );
}

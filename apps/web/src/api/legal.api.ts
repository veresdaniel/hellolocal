import { apiGetPublic } from "./client";

export type LegalPageDto = {
  key: "imprint" | "terms" | "privacy";
  title: string;
  shortDescription?: string | null; // HTML - for list view cards
  content: string; // HTML
  metaPixelId?: string | null;
  fbAppId?: string | null;
  seo: {
    title: string | null;
    description: string | null;
    image: string | null;
    keywords: string[];
    indexable?: boolean;
  };
};

export function getLegalPage(
  lang: string,
  tenantKey: string,
  pageKey: "imprint" | "terms" | "privacy"
) {
  return apiGetPublic<LegalPageDto>(`/public/${lang}/${tenantKey}/legal/${pageKey}`);
}

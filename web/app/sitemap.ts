import type { MetadataRoute } from "next";
import { localePaths } from "@/i18n/locales";
import { ocrGuidePath, siteOrigin } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [...Object.values(localePaths), ocrGuidePath].map((path) => ({ url: `${siteOrigin}${path}` }));
}

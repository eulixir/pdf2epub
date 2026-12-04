import { defaultLocale, localePaths } from "@/i18n/locales";

export const siteOrigin = "https://www.epubgo.com";
export const maintainerUrl = "https://github.com/eulixir";
export const ocrGuidePath = "/guia/pdf-digitalizado-para-epub";

export const languageAlternates = {
  ...localePaths,
  "x-default": localePaths[defaultLocale],
};

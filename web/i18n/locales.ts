import type messages from "../messages/pt-BR.json";

export const locales = ["pt-BR", "en", "es"] as const;
export type Locale = typeof locales[number];
export const defaultLocale: Locale = "pt-BR";
export const localePaths = { "pt-BR": "/", en: "/en", es: "/es" } satisfies Record<Locale, string>;
export const localeHeader = "x-epubgo-locale";
export const localeCookie = "NEXT_LOCALE";

declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}

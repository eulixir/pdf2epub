import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { defaultLocale, localePaths } from "@/i18n/locales";
import { languageAlternates, maintainerUrl, siteOrigin } from "@/lib/site";
import Converter from "./converter";

const siteIdentity = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "EpubGo",
  url: `${siteOrigin}/`,
  creator: { "@type": "Person", name: "eulixir", url: maintainerUrl },
});
const openGraphLocales = { "pt-BR": "pt_BR", en: "en_US", es: "es_ES" };

export async function generateMetadata(): Promise<Metadata> {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("Metadata")]);
  const url = localePaths[locale];
  const title = t("title");
  const description = t("description");
  return {
    metadataBase: new URL(siteOrigin),
    title,
    description,
    alternates: { canonical: url, languages: languageAlternates },
    openGraph: { type: "website", siteName: "EpubGo", url, title, description, locale: openGraphLocales[locale] },
  };
}

export default async function Page() {
  const locale = await getLocale();
  return (
    <>
      {locale === defaultLocale && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: siteIdentity }} />
      )}
      <NextIntlClientProvider><Converter /></NextIntlClientProvider>
    </>
  );
}

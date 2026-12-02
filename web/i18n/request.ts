import { cookies } from "next/headers";
import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { defaultLocale, localeCookie, locales } from "./locales";

export default getRequestConfig(async () => {
  const storedLocale = (await cookies()).get(localeCookie)?.value;
  const locale = hasLocale(locales, storedLocale) ? storedLocale : defaultLocale;

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});

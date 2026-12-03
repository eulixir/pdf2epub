"use client";

import { Analytics, type BeforeSend } from "@vercel/analytics/next";
import { localePaths } from "@/i18n/locales";
import { siteOrigin } from "@/lib/site";

const beforeSend: BeforeSend = (event) => {
  const url = new URL(event.url, siteOrigin);
  if (event.type !== "pageview" || url.origin !== siteOrigin || !Object.values(localePaths).includes(url.pathname)) {
    return null;
  }
  return { type: "pageview", url: `${url.origin}${url.pathname}` };
};

export function SiteAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}

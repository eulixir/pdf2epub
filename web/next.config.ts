import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { defaultLocale, localePaths, locales } from "./i18n/locales";

const workerPolicy = {
  key: "Content-Security-Policy-Report-Only",
  value: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self' blob:; report-to csp",
};

const config: NextConfig = {
  agentRules: false,
  async rewrites() {
    return locales.filter((locale) => locale !== defaultLocale).map((locale) => ({
      source: localePaths[locale],
      destination: localePaths[defaultLocale],
    }));
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      ...(process.env.NODE_ENV === "production" ? [
        { source: "/_next/static/:path*", headers: [workerPolicy] },
        { source: "/ocr/:path*", headers: [workerPolicy] },
      ] : []),
    ];
  },
};

export default createNextIntlPlugin()(config);

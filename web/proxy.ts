import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, localeCookie, localeHeader, localePaths, locales, type Locale } from "./i18n/locales";

const spanishSpeakingCountries = new Set([
  "AR", "BO", "CL", "CO", "CR", "CU", "DO", "EC", "ES", "GQ", "GT", "HN", "MX", "NI", "PA", "PE", "PR", "PY", "SV", "UY", "VE",
]);

function localeForCountry(country: string | null): Locale {
  if (!country || country === "BR" || country === "PT") return defaultLocale;
  return spanishSpeakingCountries.has(country) ? "es" : "en";
}

export function proxy(request: NextRequest) {
  const locale = locales.find((candidate) => localePaths[candidate] === request.nextUrl.pathname) ?? defaultLocale;

  // Negotiate on entry to the home page. Explicit language URLs and crawler requests stay stable.
  if (request.nextUrl.pathname === localePaths[defaultLocale] && request.method === "GET" && request.headers.get("sec-fetch-mode") === "navigate") {
    const preferredLocale = request.cookies.get(localeCookie)?.value;
    const destination = locales.find((candidate) => candidate === preferredLocale)
      ?? localeForCountry(request.headers.get("x-vercel-ip-country"));

    if (destination !== defaultLocale) {
      const url = request.nextUrl.clone();
      url.pathname = localePaths[destination];
      return NextResponse.redirect(url, { headers: { "Cache-Control": "private, no-store" } });
    }
  }

  const headers = new Headers(request.headers);
  headers.set(localeHeader, locale);

  if (process.env.NODE_ENV !== "production") return NextResponse.next({ request: { headers } });

  const nonce = crypto.randomUUID();
  const policy = [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "report-to csp",
  ].join("; ");

  // Next reads the request policy to put the same nonce on its rendered scripts.
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  // Leave Reporting-Endpoints unset so browsers can surface reports locally.
  response.headers.set("Content-Security-Policy-Report-Only", policy);
  return response;
}

export const config = { matcher: ["/", "/en", "/es", "/guia/pdf-digitalizado-para-epub"] };

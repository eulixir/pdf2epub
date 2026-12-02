import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, localeHeader, localePaths } from "./i18n/locales";

export function proxy(request: NextRequest) {
  const english = request.nextUrl.pathname === localePaths.en;
  const headers = new Headers(request.headers);
  headers.set(localeHeader, english ? "en" : defaultLocale);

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

export const config = { matcher: ["/", "/en"] };

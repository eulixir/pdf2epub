import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const workerPolicy = {
  key: "Content-Security-Policy-Report-Only",
  value: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self' blob:; report-to csp",
};

const config: NextConfig = {
  agentRules: false,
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

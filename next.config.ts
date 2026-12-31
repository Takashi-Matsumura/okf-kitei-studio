import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// スクリプトは 'unsafe-inline' が必要（Next.js が HTML に埋め込むため）。
// upgrade-insecure-requests は、http の localhost で読み込めなくなるブラウザがあるので付けない
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
  experimental: {
    agentFeedback: true,
  },
  // bundles/ は実行時に fs で読むため、デプロイ成果物に含める
  outputFileTracingIncludes: { "/*": ["./bundles/**/*"] },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

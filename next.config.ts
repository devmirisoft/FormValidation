import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  redirects: () => [
    { source: "/customers/:path*", destination: "/dealers/:path*", permanent: true },
    { source: "/projects/new", destination: "/fillForm", permanent: false },
    { source: "/projects/:id/request/edit", destination: "/fillForm/:id", permanent: false },
  ],
  experimental: {
    // Request-form attachments are up to 100 MB (checked again in the action); leave room for multipart overhead.
    serverActions: { bodySizeLimit: "101mb" },
    proxyClientMaxBodySize: "101mb",
  },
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

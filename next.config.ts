import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native image library must not be bundled.
  serverExternalPackages: ["sharp"],
  experimental: {
    serverActions: {
      // Reference uploads go through server actions; app-level validation caps at MAX_UPLOAD_MB (default 30).
      bodySizeLimit: "32mb",
    },
  },
  poweredByHeader: false,
  // Bundled OFL fonts used by the server-side text layer / HOMIES signature (Phase 03).
  outputFileTracingIncludes: { "/studio/**": ["./assets/fonts/**"] },
};

export default nextConfig;

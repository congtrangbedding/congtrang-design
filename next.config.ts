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
  // Phase 05 security review: basic hardening headers (no CSP yet: signed Supabase URLs + Next inline scripts, see
  // docs/SECURITY_RELEASE_REVIEW.md).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;

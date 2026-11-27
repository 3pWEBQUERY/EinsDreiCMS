import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Der Kern wird nicht gebündelt, sondern einmal aus node_modules geladen: eine Instanz
  // für Seiten und Schnittstelle (Datenbankpool, Fehlerklassen).
  serverExternalPackages: ["@einsdrei/cms"],
  reactStrictMode: true,
  headers() {
    return Promise.resolve([
      { source: "/admin/:path*", headers: securityHeaders },
      { source: "/admin", headers: securityHeaders },
      { source: "/api/:path*", headers: securityHeaders },
    ]);
  },
};

export default nextConfig;

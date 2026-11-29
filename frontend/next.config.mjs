/** @type {import('next').NextConfig} */
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const nextConfig = {
  // Monorepo: parent has package-lock.json — keep build/output rooted in frontend/
  outputFileTracingRoot: path.join(__dirname, ".."),
  allowedDevOrigins: ["10.0.0.0/8", "192.168.0.0/16"],
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com", pathname: "/**" },
    ],
  },
  async redirects() {
    return [
      { source: "/icon-192.png", destination: "/icon/192", permanent: false },
      { source: "/icon-512.png", destination: "/icon/512", permanent: false },
    ];
  },
  async rewrites() {
    const apiUrl =
      process.env.API_REWRITE_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      "http://localhost:4000";
    return [
      { source: "/api/:path*", destination: `${apiUrl}/api/:path*` },
      { source: "/uploads/:path*", destination: `${apiUrl}/uploads/:path*` },
      // Socket.io polling hits /socket.io?… (no trailing slash) — match both forms
      { source: "/socket.io", destination: `${apiUrl}/socket.io` },
      { source: "/socket.io/", destination: `${apiUrl}/socket.io/` },
      { source: "/socket.io/:path*", destination: `${apiUrl}/socket.io/:path*` },
    ];
  },
};

export default nextConfig;

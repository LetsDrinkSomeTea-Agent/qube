import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  // optional, z. B. für Betrieb unter einem Unterpfad (Reverse-Proxy)
  basePath: process.env.NEXT_BASE_PATH || undefined,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'media.forgecdn.net',
      },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
  env: {
    CF_API_KEY: process.env.CF_API_KEY,
  },
};

export default nextConfig;

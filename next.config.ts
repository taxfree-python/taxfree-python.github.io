import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NODE_ENV === 'development'
    ? { distDir: '.next-dev' }
    : { output: 'export' as const }),
  basePath: '',
  images: {
    unoptimized: true,
  },
};

export default nextConfig;

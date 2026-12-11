/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: { unoptimized: true },
  webpack: (config) => {
    config.cache = false;
    config.parallelism = 1;
    config.resolve.alias.canvas = false;
    return config;
  },
};

module.exports = nextConfig;

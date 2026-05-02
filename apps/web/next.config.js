/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@souq/shared"],
  experimental: {
    typedRoutes: false,
  },
};

module.exports = nextConfig;

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    typedRoutes: false
  },
  async rewrites() {
    const configuredApiUrl = (
      process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3001/api/v1'
    ).replace(/\/+$/, '');
    const apiBaseUrl = configuredApiUrl.endsWith('/api/v1')
      ? configuredApiUrl
      : `${configuredApiUrl}/api/v1`;

    return [{
      source: '/api/v1/:path*',
      destination: `${apiBaseUrl}/:path*`
    }];
  }
};

module.exports = nextConfig;

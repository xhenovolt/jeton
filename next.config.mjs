/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {
    root: '.',
  },
  // Ensure simplewebauthn server package is treated as external (Node-only)
  serverExternalPackages: ['@simplewebauthn/server', 'puppeteer', 'puppeteer-core', '@sparticuz/chromium'],
  // The Database page reads the migration files while it runs.
  // The PDF routes start a browser whose files are read while it runs, so they have to be named.
  outputFileTracingIncludes: {
    '/api/admin/database': ['./migrations/*.sql'],
    '/api/documents/policy': ['./node_modules/@sparticuz/chromium/bin/**'],
    '/api/documents/pdf/*': ['./node_modules/@sparticuz/chromium/bin/**'],
    '/api/contracts/*/pdf': ['./node_modules/@sparticuz/chromium/bin/**'],
    '/api/payroll/slips/*': ['./node_modules/@sparticuz/chromium/bin/**'],
    '/api/shareholders/print': ['./node_modules/@sparticuz/chromium/bin/**'],
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: 'api.dicebear.com' },
    ],
  },
};

export default nextConfig;

const path = require('node:path')
const { withSentryConfig } = require('@sentry/nextjs/config')

/** @type {import('next').NextConfig} */
const config = {
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  transpilePackages: [
    '@intent/ui',
    '@intent/types',
    '@intent/config',
    '@intent/sdk',
    '@intent/accounts',
  ],
  // The monorepo root, stated rather than inferred: a stray lockfile higher up
  // the disk was otherwise taken for it.
  outputFileTracingRoot: path.join(__dirname, '../..'),
  // The bare root and the old unprefixed screens are redirected in middleware.ts,
  // where the deployment's networks are known: a static redirect here cannot know
  // whether mainnet is served.
  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion', 'recharts'],
  },
  // The image optimizer (`/_next/image`) is off: the 14.2 line carries an
  // unauthenticated RCE in it (GHSA-2xp9-vwfh-vxw4) that is fixed only from
  // 15.5.24, and the server behind that route holds the sponsor key.
  // `next/image` still renders; it serves the source file as it is. Remove
  // this, and the matching audit ignore in the root package.json, once the
  // app is on a patched line.
  images: { unoptimized: true },
  // Dev only. The defaults (60s, 5 entries) count every polled API route as an
  // entry, so pages kept being dropped and recompiled, about 20s per click.
  onDemandEntries: { maxInactiveAge: 60 * 60 * 1000, pagesBufferLength: 200 },
}

/**
 * Sentry's wrapper does two things a plain config cannot: it injects
 * sentry.client.config.ts into the browser bundle, and it turns on Next 14's
 * instrumentation hook so instrumentation.ts runs at boot. Both are inert
 * without a DSN.
 *
 * Source maps and releases are left alone entirely. Both need an auth token
 * to talk to Sentry, and a build must not depend on one — CI has none. Turn
 * `sourcemaps.disable` off, `release.create` on, and provide
 * SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT when readable stacks in
 * Sentry are worth the step.
 */
module.exports = withSentryConfig(config, {
  sourcemaps: { disable: true },
  release: { create: false },
  telemetry: false,
})

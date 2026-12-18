const { withSentryConfig } = require('@sentry/nextjs/config');
const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion', '@dnd-kit/core', '@dnd-kit/sortable'],
  },
  // Ensure CLAUDE.md is bundled with serverless functions (needed for stream route)
  outputFileTracingIncludes: {
    '/api/admin/dev/stream': ['./CLAUDE.md'],
    '/api/admin/dev/chat': ['./CLAUDE.md'],
    // Fonts del ticket impreso (se leen con fs en runtime, el tracer no los ve solo).
    '/api/printing/**': ['./src/lib/printing/fonts/*.ttf'],
    '/api/cloudprnt/**': ['./src/lib/printing/fonts/*.ttf'],
  },
  // resvg es un binario nativo (.node) y satori carga yoga en wasm: sin bundlear.
  serverExternalPackages: ['@resvg/resvg-js', 'satori'],
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: '*.supabase.co' },
    ],
    // Solo WebP: cada formato extra es una transformación facturable aparte en Vercel.
    // AVIF ahorra ~15% de peso sobre WebP pero duplica el costo de Image Optimization.
    formats: ['image/webp'],
    // Next 16 solo acepta las calidades listadas (antes, cualquiera). Son las que
    // usan los <Image quality> del sitio; una nueva hay que sumarla acá.
    qualities: [60, 75, 78, 80, 85],
    // Mismo criterio para los anchos: cada uno es una URL distinta contra
    // /render/image/ de Supabase. Los defaults de Next llegan hasta 3840px, un
    // tamaño que ninguna card de menú usa. Esta lista cubre mobile (1x/2x),
    // tablet y desktop, y nada más.
    deviceSizes: [640, 828, 1080, 1920],
    imageSizes: [64, 128, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self)' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
        ],
      },
      {
        // CSP permisiva: todo MENOS /app y /admin, que llevan la estricta con nonce
        // (src/proxy.ts). En Vercel los headers de acá se copian al REQUEST después
        // del proxy, y Next saca el nonce de `content-security-policy` antes que de
        // la Report-Only: si esta CSP llegara al panel, Next no vería el nonce y
        // ningún script suyo lo llevaría (Sentry 1Y, 2026-12-14).
        source: '/((?!(?:app|admin)(?:/|$)).*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              // Stripe Elements / Express Checkout / Link (pago dentro de la tienda): *.js.stripe.com y link.com, según la guía de CSP de Stripe.
              // 'unsafe-eval' required by Stripe.js — no workaround available (stripe/react-stripe-js#380)
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://*.js.stripe.com https://fonts.googleapis.com https://maps.googleapis.com https://client.crisp.chat https://us-assets.i.posthog.com https://api.mapbox.com https://challenges.cloudflare.com",
              "worker-src 'self' blob: https://js.stripe.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://client.crisp.chat https://api.mapbox.com",
              "img-src 'self' data: blob: https://*.supabase.co https://images.unsplash.com https://*.stripe.com https://*.link.com https://image.crisp.chat https://storage.crisp.chat https://maps.gstatic.com https://maps.googleapis.com https://*.mapbox.com",
              "font-src 'self' https://fonts.gstatic.com https://client.crisp.chat https://api.mapbox.com",
              "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.stripe.com https://link.com https://*.link.com https://generativelanguage.googleapis.com https://api.resend.com https://client.crisp.chat wss://client.relay.crisp.chat https://storage.crisp.chat https://*.sentry.io https://*.ingest.sentry.io https://us.i.posthog.com https://us-assets.i.posthog.com https://api.mapbox.com https://events.mapbox.com https://challenges.cloudflare.com",
              // 'self' allows the landing-page hero to embed demo menu slugs in an iframe
              // maps.google.com / www.google.com: mapa de reserva del seguimiento (si Mapbox falla)
              "frame-src 'self' https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://link.com https://*.link.com https://game.crisp.chat https://challenges.cloudflare.com https://maps.google.com https://www.google.com",
              "object-src 'none'",
              // Solo menius.app puede meter estas páginas en un iframe (el mockup del
              // hero). Equivale al X-Frame-Options de abajo, en la forma moderna.
              "frame-ancestors 'self'",
              "base-uri 'self'",
              "form-action 'self'",
              "upgrade-insecure-requests",
            ].join('; '),
          },
        ],
      },
      {
        // Non-demo routes: deny framing entirely.
        // El lookahead va anclado a un segmento completo: sin `(?:/|$)`, cualquier
        // slug que EMPEZARA con "adri" (adriana-pizza…) quedaba sin X-Frame-Options.
        source: '/((?!(?:the-grill-house|la-casa-del-sabor|adri)(?:/|$)).*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      {
        // Demo restaurant slugs — allow same-origin iframe embedding for the hero phone mockup
        source: '/(the-grill-house|la-casa-del-sabor|adri)',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      {
        source: '/api/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Cache-Control', value: 'no-store, max-age=0' },
        ],
      },
      {
        source: '/:slug((?!app|api|auth|admin|blog|_next|favicon|robots|sitemap|sw\\.js|icons|images|manifest|offline|privacy|terms|cookies|faq|changelog|status|start|onboarding|setup-profesional|demo|login|signup|kds|counter|monitoring).*)',
        headers: [
          // Align with app/[slug]/page.tsx revalidate=300 — fewer origin hits, faster repeat views at the edge
          { key: 'Cache-Control', value: 'public, s-maxage=300, stale-while-revalidate=600' },
        ],
      },
      {
        // Fotos del sitio Buccaneer v2: la regla de arriba también las agarra (su regex cruza "/")
        // y las dejaba sin caché de navegador. Cada foto nueva lleva nombre nuevo → inmutables.
        // Va DESPUÉS: con la misma clave gana la última regla. `:file+` exige al menos un
        // segmento, así que nunca toca el menú /buccaneer ni la página /buccaneer-v2.
        source: '/buccaneer/v2/:file+',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/:slug/orden/:orderNumber*',
        headers: [
          // Sin Clear-Site-Data: obligaba a Chrome a vaciar su caché antes de mostrar la
          // página, y en Android eso tardaba 25-50 s (medido en un Galaxy A57, 2026-12-18).
          // no-store ya alcanza para no mostrar nunca un seguimiento viejo.
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
        ],
      },
      {
        source: '/:slug/checkout',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
        ],
      },
      {
        source: '/:slug/review/:orderId',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
  poweredByHeader: false,
};

module.exports = withBundleAnalyzer(withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: '/monitoring',
  hideSourceMaps: true,
  // Strips the SDK's own debug logging from the client bundle. We never set
  // `debug: true`, so this is pure weight every menu visitor was downloading.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
  },
}));

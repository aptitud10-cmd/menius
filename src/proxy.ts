import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { createLogger } from '@/lib/logger';
import { safeNextPath, isCounterAppUserAgent, isKitchenAppUserAgent, deviceHomePath } from '@/lib/safe-next';
import { getDeviceSession } from '@/lib/auth/device-session';
import { spanishPathFor } from '@/lib/blog-slugs';
import { LANDING_REGION_COOKIE, landingRewritePath, normalizeCountry } from '@/lib/landing-variant';
import { dashboardCsp, isStrictCspPath, newCspNonce } from '@/lib/csp/dashboard-csp';

const logger = createLogger('middleware');

const MAIN_DOMAIN = process.env.NEXT_PUBLIC_APP_DOMAIN || '';

export async function proxy(request: NextRequest) {
  if (!isStrictCspPath(request.nextUrl.pathname)) return handle(request);

  // CSP estricta del panel, OBLIGATORIA desde 2026-12-15 (src/lib/csp/dashboard-csp.ts).
  // Va en el REQUEST para que Next.js tome el nonce al renderizar, y en la
  // respuesta para que el navegador la aplique (bloquea) y reporte a Sentry.
  const nonce = newCspNonce();
  const csp = dashboardCsp(nonce);
  request.headers.set('content-security-policy', csp);
  request.headers.set('x-nonce', nonce);
  const res = await handle(request);
  res.headers.set('Content-Security-Policy', csp);
  return res;
}

async function handle(request: NextRequest) {
  let response = NextResponse.next({ request: { headers: request.headers } });

  let detectedLocale: string | null = null;
  if (!request.cookies.get('menius_locale')?.value) {
    const acceptLang = request.headers.get('accept-language') || '';
    const primaryLang = acceptLang.split(',')[0]?.split(';')[0]?.split('-')[0]?.trim().toLowerCase();
    // Spanish only when the device asks for it. Everything else — crawlers that
    // send no Accept-Language (Googlebot, link previews) and owners whose phone
    // is in Chinese, Korean, Greek… — gets English, the main market.
    detectedLocale = primaryLang === 'es' ? 'es' : 'en';
    request.cookies.set({ name: 'menius_locale', value: detectedLocale });
    response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.set('menius_locale', detectedLocale, {
      path: '/',
      maxAge: 365 * 24 * 60 * 60,
      sameSite: 'lax',
    });
  }

  const hostname = request.headers.get('host') || '';
  const isMainDomain = !MAIN_DOMAIN || hostname === MAIN_DOMAIN || hostname.startsWith('localhost') || hostname.startsWith('127.0.0.1');

  // Landing: `/` es inglés y `/es` español (con hreflang). Quien tiene la cookie
  // en español —o la pide su navegador en la primera visita— va a /es. Los bots
  // sin Accept-Language: es reciben inglés y no se redirigen. SOLO en el dominio
  // principal: en el dominio propio de un restaurante, `/` es su menú.
  // Lo mismo para /faq y /blog (2026-12-02): cada idioma tiene su URL.
  const esPath =
    isMainDomain && request.method === 'GET' && request.cookies.get('menius_locale')?.value === 'es'
      ? request.nextUrl.pathname === '/' ? '/es' : spanishPathFor(request.nextUrl.pathname)
      : null;
  if (esPath) {
    const esUrl = request.nextUrl.clone();
    esUrl.pathname = esPath;
    const redirect = NextResponse.redirect(esUrl, 307);
    // Depende de la cookie: nunca en caché (next.config pone public, s-maxage en `/`).
    redirect.headers.set('Cache-Control', 'private, no-store');
    if (detectedLocale) {
      redirect.cookies.set('menius_locale', detectedLocale, { path: '/', maxAge: 365 * 24 * 60 * 60, sameSite: 'lax' });
    }
    return redirect;
  }

  // Landing en español por PAÍS, no por idioma (Pedro 2026-12-08, src/lib/landing-variant.ts).
  // /es con país de EE. UU., desconocido (local) o fuera del mapa de precios → la
  // página /es tal cual (es-US). Otro país → REWRITE a la ruta estática de su región
  // (/es/r/<región>, es-intl); la URL visible sigue siendo /es. Sin selector de
  // país: manda la IP. La cookie menius_region solo fuerza la región en desarrollo
  // (en producción se ignora, para que nadie elija un país más barato). Middleware corre antes
  // de la caché de Vercel: cada variante se cachea en su propia ruta interna.
  // Solo /es exacto: /es/blog, /es/faq, /es/precios y /es/comparar no se tocan.
  if (isMainDomain && (request.method === 'GET' || request.method === 'HEAD') && request.nextUrl.pathname === '/es') {
    const country = normalizeCountry(request.headers.get('x-vercel-ip-country'));
    const target = landingRewritePath({
      pathname: '/es',
      country,
      regionCookie: process.env.NODE_ENV === 'production' ? null : request.cookies.get(LANDING_REGION_COOKIE)?.value,
    });
    const landing = target
      ? NextResponse.rewrite(new URL(target, request.url), { request: { headers: request.headers } })
      : response;
    if (target && detectedLocale) {
      landing.cookies.set('menius_locale', detectedLocale, { path: '/', maxAge: 365 * 24 * 60 * 60, sameSite: 'lax' });
    }
    return landing;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request: { headers: request.headers } });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
          if (detectedLocale) {
            response.cookies.set('menius_locale', detectedLocale, {
              path: '/',
              maxAge: 365 * 24 * 60 * 60,
              sameSite: 'lax',
            });
          }
        },
      },
    }
  );

  const path = request.nextUrl.pathname;

  // La sección entera y lo que cuelga de ella, no cualquier ruta que empiece igual:
  // con startsWith('/app'), /apple-icon (ícono de "Agregar a inicio" del iPhone) y
  // el menú de una tienda llamada "apple…" mandaban al login.
  const under = (base: string) => path === base || path.startsWith(`${base}/`);
  const isDashboard = under('/app') || under('/kds') || under('/counter');
  const isAdmin = under('/admin');
  const isOnboarding = under('/onboarding');
  const isAuthPage = path === '/login' || path === '/signup';
  const isAuthCallback = path.startsWith('/auth/callback');
  const needsAuth = isDashboard || isAdmin || isOnboarding || isAuthPage;

  if (isAuthCallback) return response;

  // Skip auth + DB queries entirely for public routes (menu, blog, landing, etc.)
  if (!needsAuth) {
    // API routes should never be rewritten — they need to stay as /api/...
    if (path.startsWith('/api/')) {
      return response;
    }

    if (!isMainDomain) {
      const cleanHost = hostname.replace(/:\d+$/, '');
      const { data: restaurant } = await supabase
        .from('restaurants')
        .select('slug')
        .eq('custom_domain', cleanHost)
        .maybeSingle();
      if (restaurant?.slug) {
        const url = request.nextUrl.clone();
        url.pathname = `/${restaurant.slug}${path === '/' ? '' : path}`;
        const rewriteResponse = NextResponse.rewrite(url);
        rewriteResponse.headers.set('X-Frame-Options', 'DENY');
        rewriteResponse.headers.set('X-Content-Type-Options', 'nosniff');
        rewriteResponse.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
        return rewriteResponse;
      }
    }
    return response;
  }

  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    // The tablet apps (Counter and Kitchen) never see the password login: they pair with a code.
    const ua = request.headers.get('user-agent');
    if ((path === '/counter' && isCounterAppUserAgent(ua)) || (path === '/kds' && isKitchenAppUserAgent(ua))) {
      return NextResponse.redirect(new URL('/connect', request.url));
    }
    if (isDashboard || isAdmin || isOnboarding) {
      // Remember where they were going (e.g. /app/link?code=… from the tablet's QR)
      // so login lands them there instead of on the dashboard home.
      const loginUrl = new URL('/login', request.url);
      if (path !== '/app') loginUrl.searchParams.set('next', path + request.nextUrl.search);
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  // A tablet paired with a code gets the order screens and nothing else — the
  // Counter and the kitchen display (/kds), which only show and move orders.
  // Dashboard, billing, admin, onboarding and the login pages send it back to
  // its home: /kds for the MENIUS Kitchen app, /counter for everything else.
  // (Checked before the admin gate — an admin's paired tablet is still a tablet.)
  // Exception: the owner unlocked the panel on the tablet with their PIN (10 min,
  // server-side) — then /app works; the sensitive bits still refuse a tablet.
  const isOrderScreen = path === '/counter' || path === '/kds';
  const device = !isOrderScreen ? await getDeviceSession(supabase) : null;
  if (device?.isDevice) {
    const toCounter = NextResponse.redirect(new URL(deviceHomePath(request.headers.get('user-agent')), request.url));
    response.cookies.getAll().forEach((c) => toCounter.cookies.set(c));
    return toCounter;
  }
  // The MENIUS admin is never reachable from a tablet, PIN or not.
  if (device?.isTablet && (isAdmin || isOnboarding || isAuthPage)) {
    const toPanel = NextResponse.redirect(new URL('/app', request.url));
    response.cookies.getAll().forEach((c) => toPanel.cookies.set(c));
    return toPanel;
  }

  // Admin routes: require auth + must be a recognised admin email
  if (isAdmin) {
    const adminEmails = (process.env.ADMIN_EMAIL ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (!adminEmails.length || !adminEmails.includes((user.email ?? '').toLowerCase())) {
      return NextResponse.redirect(new URL('/app', request.url));
    }
    return response;
  }

  // Single query: profile + subscription in parallel
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('default_restaurant_id')
    .eq('user_id', user.id)
    .maybeSingle();

  const hasRestaurant = !profileError && !!profile?.default_restaurant_id;
  const adminEmails = (process.env.ADMIN_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const isAdminUser = adminEmails.length > 0 && adminEmails.includes((user.email ?? '').toLowerCase());

  if (isAuthPage) {
    if (hasRestaurant) {
      const next = safeNextPath(request.nextUrl.searchParams.get('next'));
      return NextResponse.redirect(new URL(next ?? '/app', request.url));
    }
    if (isAdminUser) {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
    return NextResponse.redirect(new URL('/onboarding/create-restaurant', request.url));
  }

  if (isDashboard && !hasRestaurant) {
    return NextResponse.redirect(new URL('/onboarding/create-restaurant', request.url));
  }

  if (isOnboarding && hasRestaurant) {
    return NextResponse.redirect(new URL('/app', request.url));
  }

  const isBillingPage = path === '/app/billing';
  const isSubscriptionWall = path === '/app/subscription-expired';
  const isVerifyEmailWall = path === '/app/verify-email';

  // Enforce email verification before dashboard access
  if (isDashboard && !isBillingPage && !isSubscriptionWall && !isVerifyEmailWall) {
    if (user && !user.email_confirmed_at) {
      return NextResponse.redirect(new URL('/app/verify-email', request.url));
    }
  }

  if (isDashboard && hasRestaurant && profile?.default_restaurant_id && !isBillingPage && !isSubscriptionWall && !isVerifyEmailWall) {
    try {
      const { data: subscription } = await supabase
        .from('subscriptions')
        .select('status, current_period_end, trial_end, plan_id')
        .eq('restaurant_id', profile.default_restaurant_id)
        .maybeSingle();

      const now = new Date();

      if (subscription) {
        const { status } = subscription;
        // trial_end in future → full access (covers legacy 'trialing' + admin extensions)
        const trialStillValid = subscription.trial_end && new Date(subscription.trial_end) > now;

        if (status === 'active' || status === 'past_due') {
          // paid plan — allow
        } else if (trialStillValid) {
          // legacy trial still running — allow
        } else if (status === 'free' || subscription.plan_id === 'free') {
          // FREE plan — always allow (limits enforced at order-creation time)
        } else if (status === 'canceled' || status === 'trialing') {
          // canceled or expired trial → treat as FREE (no hard block, limits enforced later)
        } else {
          // unknown status — allow with free-tier limits (graceful degradation)
        }
        // No redirect in any case — the /app/subscription-expired page is retired.
        // Access is always granted; feature gating happens at the API level.
      }
      // No subscription row at all → FREE tier, allow access
    } catch {
      // Graceful degradation: if subscription check fails, allow access.
      // This prevents a DB outage from locking all users out of their dashboards.
      logger.error('Subscription check failed — allowing access (graceful degradation)', {
        restaurantId: profile.default_restaurant_id,
      });
    }
  }

  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  return response;
}

export const config = {
  matcher: [
    '/app/:path*',
    '/kds/:path*',
    '/counter',
    '/onboarding/:path*',
    '/login',
    '/signup',
    '/auth/callback',
    '/admin',
    '/admin/:path*',
    // Exclude API routes, static files, and assets from middleware
    '/((?!api/|_next/static|_next/image|favicon|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js)$).*)',
  ],
};

# MENIUS

SaaS de menús digitales + POS para restaurantes en LatAm.
Repo: `github.com/aptitud10-cmd/menius` (main) · Prod: `menius.app` (Vercel auto-deploy)
Stack: Next.js 16 App Router · React 19 · TypeScript 6 strict · Tailwind 4 · Supabase (RLS multi-tenant) · Stripe Connect · Resend · Zod 4 · Vitest + Playwright

> Detalles extendidos (schema DB, env vars, clientes, crons, dev tool, stack extra) viven en memorias on-demand en `~/.claude/projects/c--Users-willi-menius/memory/`. Pedime lo que necesites.

> **Next.js 16 ≠ lo que tenés en el training.** Antes de escribir código de Next (routing, caching, params, middleware/proxy), leé la guía relevante en `node_modules/next/dist/docs/` y respetá los deprecation notices. El middleware vive en `src/proxy.ts`.

## Comandos
- `npm run dev` — dev server
- `npx tsc --noEmit` — typecheck (no hay script, usar esto)
- `npm run lint` — ESLint sobre `src`
- `npm test` — Vitest (`src/__tests__/`)
- `npm run test:e2e` — Playwright (`e2e/`)
- `npm run build` — build de producción

## Cómo trabajar (obligatorio)
1. **Tareas grandes → SDD**: spec en `docs/specs/NOMBRE.md` + tasks en `docs/tasks/NOMBRE_TASKS.md`, esperar mi OK, después implementar task por task. Usar `/spec`.
2. **Antes de editar**: leer los archivos que vas a tocar y sus tests. No asumir firmas ni nombres de columnas.
3. **Antes de decir "listo"**: correr `/verificar` (typecheck + lint + tests + build). No declarar terminado con errores.
4. **Cambios de UI**: verificar en el browser con Playwright MCP (mobile 390px primero — los clientes piden desde el celular).
5. **Si cometés un error que yo te corrijo**: proponé agregar la regla a este archivo.
6. Commits chicos y descriptivos, en español, convención `feat(scope): ...` / `fix(scope): ...`.
7. Nunca push directo a `main` sin que yo lo pida — `main` hace auto-deploy a prod.

## Auth — patrones que NO son derivables
- Tenant: `getTenant()` → `{ userId, restaurantId } | null`
- Admin: `verifyAdmin()` (usa `ADMIN_EMAIL` env, soporta CSV: `a@x.com,b@x.com`)
- Cron: header `Authorization: Bearer ${CRON_SECRET}`
- API pública v1: `validateApiKey()` — header `x-api-key` o `Authorization: Bearer`
- **Excepción**: `admin/regenerate-images/route.ts` usa `getTenant()`, NO `verifyAdmin()`

## Supabase clients
- `createBrowserClient()` — client components
- `createServerClient()` — server components/route handlers (respeta RLS)
- `createAdminClient()` — service role, bypasa RLS
- Regla: service role NUNCA en cliente. Usar admin client en orders/billing/cron.

## Planes y comisiones (CRÍTICO)
Tipos: `'free' | 'starter' | 'pro' | 'business'`
- **`free` NUNCA se guarda en DB** — solo acepta `starter|pro|business`
- `free` lo infiere `getEffectivePlanId()` cuando no hay subscripción activa
- Siempre usar `getEffectivePlanId(rid)` o `hasPlanAccess(rid, 'pro')` para chequear
- Aliases legacy: `basic`→`starter`, `enterprise`→`business` (`resolvePlanId()`)
- Trial: 14 días, plan `starter` estado `trialing`

Pagos online con tarjeta (desde 2026-12-10): **direct charges** en la cuenta Stripe PROPIA del restaurante
(`controller`: panel full, fees.payer=account, losses.payments=stripe → `RESTAURANT_ACCOUNT_CONTROLLER`).
- MENIUS cobra 0% por pedido y no paga tarifas de Stripe/Connect ni responde por reembolsos/disputas
- Todo cobro/reembolso/disputa va con `{ stripeAccount }`; `orders.stripe_account_id` = cuenta que cobró
- Webhook de pagos = destino "Connected accounts": validar `event.account` == `orders.stripe_account_id`
- free: no permite online · Wompi (Colombia): 0% MENIUS (Wompi cobra aparte)
- Reembolso con datos de la fila del pedido: antes `paymentBelongsToOrder()` (PI.metadata.order_id)
- Plan Comisión 4%: ELIMINADO (2026-12-10). No reintroducir.

## Órdenes
Estados DB: `pending|confirmed|preparing|ready|delivered|cancelled`
(API v1 además: `accepted|delivering|completed`)
- **Idempotency-Key obligatorio** en `/api/orders` → mismo key = misma orden
- **FK modifiers**: validar `group_id`/`option_id` ANTES de insertar
- `notifyNewOrder()` no bloquea la respuesta

## Product slim pattern (no romper)
`[slug]/page.tsx` SLIMEA productos antes de pasarlos a `MenuShell`:
- `modifier_groups: []`, `variants: []`, `extras: []`
- agrega flag `has_modifiers: boolean`
- lazy fetch en `CustomizationSheet` → `GET /api/product-modifiers?productId=xxx`

Reduce RSC payload de ~2MB → ~200KB en catálogos grandes (ej: Buccaneer).
**No añadir `modifier_groups` al prop sin actualizar el patrón de lazy load.**

## Caching
- ISR menús: `export const revalidate = 300` (esta es la capa de cache real del menú)
- `menu-data.ts` usa `React.cache()` (dedup dentro del render), NO `unstable_cache` con tags
- **Al editar menú**: `revalidatePublicMenu(slug)` → `revalidatePath` (path-based, no tags)
- No uses `Date.now()` en queries (rompe cache)

## Convenciones código
- TS strict — no `any` (usar `unknown` en catch)
- Route handlers POST: `export const dynamic = 'force-dynamic'`
- Validar args (Zod o manual) ANTES de cualquier DB call
- Errores: `logger.error()` + `captureError()` a Sentry en casos críticos
- **Migraciones aplicadas son inmutables** — crear archivo nuevo
- `.maybeSingle()` cuando el resultado puede ser null

## Store overrides
`src/lib/store-overrides.ts` → feature flags por slug
Uso en client: `const config = useStoreConfig()`
Activos: `buccaneer` (`optimizeImages: true`)

## Large catalog mode
Se activa auto si `productos > 80 || categorías > 12`.
Filtros por categoría + layout distinto de ProductCard.

## Reglas que NO romper
1. RLS — distinguir admin client vs server client
2. Idempotency en `/api/orders`
3. Cache invalidation al editar menú
4. Webhook idempotency (tabla `processed_webhook_events`)
5. FK modificadores
6. Plan IDs en DB: nunca `free`
7. Migraciones inmutables
8. Stripe webhooks: verificar signature + 200 rápido
9. Product slim pattern (arriba)
10. `ADMIN_EMAIL` puede ser CSV
11. **Columnas en select explícito**: Si un query usa columnas específicas (no `select('*')`), CADA columna debe existir en `supabase/schema.sql` (dump real de prod, fuente de verdad). Antes de hacer un select explícito, verificar TODAS las columnas ahí — NO en `supabase/migrations/`, que está incompleto (muchas columnas se aplicaron a mano sin migración). Un select explícito con una columna inexistente en prod rompe la tienda (error 42703 → notFound()). Regenerar `schema.sql` desde prod tras cualquier cambio de schema (vía MCP Supabase o `supabase db dump`).

## Android Counter app
`apps/menius-counter-android/` — APK único para todos los restaurantes.
- WebView carga `menius.app` (login → Counter); misma sesión que web
- Impresión térmica ESC/POS vía Bluetooth (`MeniusAndroid.printReceipt(json)`)
- Config: `AppConfig.kt` — URL base + START_PATH
- Build: Android Studio Hedgehog+, JDK 17, API 26+
- Multi-tenant: cada restaurante inicia sesión con su cuenta MENIUS

## Planes bloqueados (NO ejecutar ni proponer)
- **GTM 1→20 restaurantes** → `.specify/docs/gtm/` (local, sin trackear) — ⛔ BLOQUEADO hasta: alcance de lanzamiento cerrado + Buccaneer 30 días en vivo con ≥15 pedidos directos/semana y dueño como referencia.

## Qué NO está aquí (lo leo del repo cuando hace falta)
- Estructura de directorios → el repo
- Schema DB completo → `supabase/schema.sql` (dump de prod, fuente de verdad — las migraciones están incompletas)
- Env vars → `.env.local` + `src/lib/env.ts`
- Precios/límites de planes → `src/lib/plans.ts`
- Cron schedules → `vercel.json`
- Clientes activos → query a `restaurants`
- Stack extendido (Gemini, fal.ai, Twilio, etc.) → `package.json` + env

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

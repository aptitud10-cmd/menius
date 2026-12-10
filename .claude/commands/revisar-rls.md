---
description: Revisa aislamiento multi-tenant (RLS + uso de clientes Supabase) en lo que cambió o en una ruta dada.
argument-hint: [ruta o carpeta opcional]
---

Objetivo: que ningún restaurante pueda leer o modificar datos de otro.

Alcance: $ARGUMENTS (si está vacío, revisá los archivos cambiados vs `main` con `git diff main --name-only`).

Revisá:
1. **Cliente correcto**: `createAdminClient()` (bypasa RLS) solo en orders/billing/cron/webhooks/admin. En cualquier otro lado debe ser `createServerClient()`. Nunca service role en código de cliente (`'use client'`, `src/components`, `src/hooks`, `src/store`).
2. **Filtro por tenant**: toda query con admin client debe filtrar explícitamente por `restaurant_id` obtenido de `getTenant()` (o validado contra él), nunca de un parámetro del request sin verificar.
3. **Auth en route handlers**: cada `route.ts` en `src/app/api` debe llamar `getTenant()`, `verifyAdmin()`, `validateApiKey()` o verificar `CRON_SECRET`/firma de webhook ANTES de tocar la DB. Listá las rutas públicas a propósito.
4. **Políticas RLS**: para tablas tocadas, confirmá en `supabase/schema.sql` que RLS está habilitado y que las policies limitan por restaurante.
5. **IDs del cliente**: UUIDs que vienen del body/query se validan (Zod) y se verifica que pertenezcan al tenant.

Entregá una tabla: archivo · problema · severidad (crítico/alto/medio) · fix sugerido. No cambies código hasta que te diga.

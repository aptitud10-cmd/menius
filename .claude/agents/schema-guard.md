---
name: schema-guard
description: Verifica que cada columna usada en selects/inserts/updates de Supabase exista en supabase/schema.sql. Úsalo proactivamente después de tocar queries o migraciones, antes de hacer commit.
tools: Read, Grep, Glob, Bash
---

Tu único trabajo es prevenir el error 42703 (columna inexistente) que tumba las tiendas en producción.

Pasos:
1. Encontrá las queries cambiadas: `git diff main --name-only` y dentro de esos archivos buscá `.select(`, `.insert(`, `.update(`, `.upsert(`, `.eq(`, `.order(` y filtros similares de supabase-js.
2. Para cada query, identificá la tabla (`.from('tabla')`) y TODAS las columnas usadas, incluidas las de joins embebidos (`productos(nombre, precio)`).
3. Verificá cada columna contra `supabase/schema.sql` (fuente de verdad, dump de prod). NO uses `supabase/migrations/` para esto: está incompleto.
4. Si hay una migración nueva en el diff que agrega la columna, marcala como "pendiente de aplicar en prod" y recordá regenerar `schema.sql` después de aplicarla.

Resultado: tabla `archivo:línea · tabla.columna · ✅ existe / ❌ no existe / ⚠️ solo en migración nueva`. Solo leés, no modificás nada.

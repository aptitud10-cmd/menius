---
description: Arranca una feature con Spec-Driven Development (spec + tasks, sin código todavía).
argument-hint: <nombre-de-la-feature> <descripción>
---

Feature: $ARGUMENTS

NO escribas código todavía. Seguí estos pasos:

1. Investigá el código relacionado: rutas, componentes, tablas (en `supabase/schema.sql`), tests existentes. Anotá los archivos clave.
2. Escribí `docs/specs/<NOMBRE>.md` con:
   - Objetivo y por qué (1 párrafo)
   - Alcance: qué entra y qué NO entra
   - Flujo de usuario (cliente / counter / driver / dashboard, según aplique)
   - Cambios de datos: tablas/columnas nuevas, migración nueva (nunca editar una aplicada), impacto en RLS
   - Endpoints afectados y validación (Zod)
   - Riesgos contra las "Reglas que NO romper" de CLAUDE.md
   - Cómo se prueba (unit, e2e, manual en Buccaneer)
3. Escribí `docs/tasks/<NOMBRE>_TASKS.md`: lista numerada de tasks chicas, cada una verificable sola, con los archivos que toca.
4. Si algo es ambiguo, listá las preguntas al final del spec.

Después pará y esperá mi OK. Cuando lo apruebe, implementá UNA task a la vez, corré `/verificar` después de cada una y marcala como hecha en el archivo de tasks.

---
description: Corre typecheck, lint, tests y build. Úsalo antes de decir que algo está listo.
---

Verificá el estado del proyecto en este orden y no te saltes pasos:

1. `npx tsc --noEmit`
2. `npm run lint`
3. `npm test`
4. `npm run build`

Reglas:
- Si un paso falla, arreglá la causa real (no silencies con `any`, `@ts-ignore`, `eslint-disable` ni borrando tests) y volvé a correr desde el paso 1.
- Si un fallo NO tiene que ver con los cambios de esta sesión, no lo toques: reportalo aparte.
- Máximo 3 rondas de arreglos. Si sigue fallando, pará y explicame qué pasa.

Al final dame un resumen corto: ✅/❌ por paso y qué arreglaste.
